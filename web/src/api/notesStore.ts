import { ApiError, apiFetch, isNotFound } from "@/api/client";
import {
  empty,
  storageError,
  type PersonalNote,
  type SongHeader,
  type NoteError,
} from "./personalNotes";

// An empty pending body means delete. Keep it until the server acknowledges
// it, including across reloads. public/offline.js uses the same format.
type LocalNote = PersonalNote & { pending?: boolean; editId?: string };

// One writer per mounted account. Network replies never replace a newer
// pending edit, even if a save overlaps the initial read or another tab.
export function createNotesStore(owner: string | null) {
  const key = `lyrics:notes:${owner}`;
  const url = `/api/v1/users/${encodeURIComponent(owner ?? "")}/notes`;
  let snapshot = empty;
  let notify = () => {};
  let running = false;
  let again = false;
  let controller: AbortController | undefined;
  let retry: number | undefined;

  function local(): LocalNote[] {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (
      !Array.isArray(data) ||
      !data.every(
        (n) =>
          n &&
          typeof n.id === "string" &&
          typeof n.title === "string" &&
          typeof n.body === "string" &&
          typeof n.slug === "string" &&
          typeof n.language === "string",
      )
    )
      throw new Error(storageError);
    return data;
  }

  // On sign-out remove the local copy. Unsynced changes must survive so
  // the same reader can reconnect without losing work.
  function forgetSynced() {
    if (!owner) return;
    try {
      const queued = local().filter((n) => n.pending);
      if (queued.length) localStorage.setItem(key, JSON.stringify(queued));
      else localStorage.removeItem(key);
    } catch {
      // Storage may be disabled. Never block sign-out.
    }
  }

  function show(rows: LocalNote[], error: NoteError = "", ready = true) {
    snapshot = {
      ready,
      notes: rows
        .filter((n) => n.body)
        .sort((a, b) => a.title.localeCompare(b.title, "el") || a.id.localeCompare(b.id)),
      pending: rows.some((n) => n.pending),
      error: error || (rows.some((n) => n.rejected) ? "notesRejected" : ""),
    };
    notify();
  }

  function write(rows: LocalNote[], error: NoteError = "") {
    const value = JSON.stringify(rows);
    if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
    show(rows, error);
  }

  function save({ id, title, slug, language }: SongHeader, body: string) {
    if (!owner) return storageError;
    try {
      write([
        ...local().filter((n) => n.id !== id),
        { id, title, slug, language, body, pending: true, editId: crypto.randomUUID?.() },
      ]);
    } catch {
      return storageError;
    }
    void sync();
    return "";
  }

  async function syncOnce(signal: AbortSignal) {
    let retryWrites = false;
    const pending = local().filter((n) => n.pending);
    for (const { id } of pending) {
      if (signal.aborted) return;
      // An earlier request may have outlived this queued edit.
      const note = local().find((row) => row.id === id);
      if (!note?.pending || note.rejected) continue;
      let missing = false;
      let rejected = false;
      const endpoint = `${url}/${encodeURIComponent(note.id)}`;
      try {
        await apiFetch(endpoint, {
          method: note.body ? "PUT" : "DELETE",
          body: note.body ? { body: note.body } : undefined,
          signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        });
      } catch (error) {
        if (signal.aborted) return;
        if (isNotFound(error)) {
          missing = true;
        } else if (note.body && error instanceof ApiError && error.isValidation) {
          // Keep the draft, but only a new edit can fix a validation error.
          rejected = true;
        } else {
          // Account-wide errors and throttling apply to every remaining write.
          if (error instanceof ApiError && [401, 403, 429].includes(error.status)) throw error;
          retryWrites = true;
          continue;
        }
      }
      if (signal.aborted) return;
      const rows = local();
      const current = rows.find((n) => n.id === note.id);
      if (current?.pending && current.editId === note.editId && current.body === note.body) {
        if (rejected) current.rejected = true;
        else {
          if (missing) current.body = "";
          delete current.pending;
          delete current.editId;
        }
        write(rows.filter((n) => n.body || n.pending));
      }
    }
    const before = localStorage.getItem(key);
    const remote = await apiFetch<PersonalNote[]>(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (signal.aborted) return;
    // Another tab might already have sent and acknowledged an edit
    // since this read began. Never let the old response roll it back.
    if (localStorage.getItem(key) !== before) {
      again = true;
      return;
    }
    const queued = local().filter((n) => n.pending);
    const ids = new Set(queued.map((n) => n.id));
    const merged = [...remote.filter((n) => !ids.has(n.id)), ...queued];
    try {
      write(merged, retryWrites ? "notesSyncError" : "");
    } catch {
      show(merged, storageError);
    }
    if (retryWrites) retry = window.setTimeout(sync, 30000);
  }

  async function sync() {
    if (!controller || !navigator.onLine) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    const { signal } = controller;
    window.clearTimeout(retry);
    try {
      // Serialize even the initial read with other tabs for this owner.
      // A waiting tab reads the queue only after the previous writer exits.
      if (navigator.locks) {
        await navigator.locks.request(key, { signal }, () => syncOnce(signal));
      } else {
        await syncOnce(signal);
      }
    } catch {
      if (signal.aborted) return;
      snapshot = {
        ...snapshot,
        error: "notesSyncError",
      };
      notify();
      retry = window.setTimeout(sync, 30000);
    } finally {
      running = false;
      if (again) {
        again = false;
        void sync();
      }
    }
  }

  function subscribe(callback: () => void) {
    if (!owner) return () => {};
    notify = callback;
    controller = new AbortController();
    const refresh = () => {
      try {
        show(local(), "", !navigator.onLine || localStorage.getItem(key) !== null);
      } catch {
        show([], storageError);
      }
    };
    const changed = (e: StorageEvent) => {
      if (e.key === key) refresh();
    };
    refresh();
    void sync();
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("storage", changed);
    return () => {
      controller?.abort();
      controller = undefined;
      window.clearTimeout(retry);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", changed);
    };
  }
  return { read: () => snapshot, subscribe, save, forgetSynced };
}
