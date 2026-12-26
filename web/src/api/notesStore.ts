import { noteCache } from "../../public/offline.notes.js";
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

  const cache = noteCache(key);
  let rows = new Map<string, LocalNote>();
  let refreshNeeded = true;

  // Drop both the snapshot and acknowledged edits on sign-out. A newer
  // edit can shadow a pending row from an older version of the app.
  function forgetSynced() {
    if (!owner) return;
    try {
      const changes = cache.changes();
      const queued = [...cache.snapshot().values()].filter((n) => n.pending && !changes.has(n.id));
      if (queued.length) localStorage.setItem(key, JSON.stringify(queued));
      else localStorage.removeItem(key);
      for (const [id, note] of changes) if (!note.pending) cache.remove(id);
    } catch {
      // Storage may be disabled. Never block sign-out.
    }
  }

  function show(error: NoteError = "", ready = true) {
    const notes = [...rows.values()];
    const visible = notes.filter((n) => n.body);
    snapshot = {
      ready,
      byId: new Map(visible.map((n) => [n.id, n])),
      notes: visible,
      pending: notes.some((n) => n.pending),
      error: error || (notes.some((n) => n.rejected) ? "notesRejected" : ""),
    };
    notify();
  }

  function save({ id, title, slug, language }: SongHeader, body: string) {
    if (!owner) return storageError;
    try {
      if (!controller || snapshot.error === storageError) rows = cache.read();
      const note = {
        id,
        title,
        slug,
        language,
        body,
        pending: true,
        editId: crypto.randomUUID?.(),
      };
      cache.put(note);
      rows.set(id, note);
      show();
    } catch {
      return storageError;
    }
    void sync();
    return "";
  }

  async function syncOnce(signal: AbortSignal) {
    let retryWrites = false;
    const fetchAll = refreshNeeded;
    refreshNeeded = false;
    if (fetchAll) rows = cache.read();
    const pending = [...rows.values()].filter((n) => n.pending);
    for (const { id } of pending) {
      if (signal.aborted) return;
      // An earlier request may have outlived this queued edit.
      const note: LocalNote | undefined = cache.get(id);
      if (!note?.pending || note.rejected) {
        if (note) rows.set(id, note);
        else rows.delete(id);
        continue;
      }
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
      const current: LocalNote | undefined = cache.get(id);
      if (current?.pending && current.editId === note.editId && current.body === note.body) {
        const updated = { ...current };
        if (rejected) updated.rejected = true;
        else {
          if (missing) updated.body = "";
          delete updated.pending;
          delete updated.editId;
        }
        cache.put(updated);
        rows.set(id, updated);
      }
    }
    const error = retryWrites ? "notesSyncError" : "";
    if (retryWrites) retry = window.setTimeout(refresh, 30000);
    if (!fetchAll) {
      show(error);
      return;
    }

    const before = cache.snapshot();
    const changes = cache.changes();
    const remote = await apiFetch<PersonalNote[]>(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (signal.aborted) return;
    // Do not compact over a save or acknowledgement made during the GET.
    if (
      before !== cache.snapshot() ||
      JSON.stringify([...changes]) !== JSON.stringify([...cache.changes()])
    ) {
      refreshNeeded = true;
      again = true;
      return;
    }
    const merged = new Map<string, LocalNote>(remote.map((n) => [n.id, n]));
    for (const [id, note] of before) if (note.pending && !changes.has(id)) merged.set(id, note);
    const value = JSON.stringify([...merged.values()]);
    for (const [id, note] of changes) if (note.pending) merged.set(id, note);
    rows = merged;
    try {
      if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
      for (const [id, note] of changes) if (!note.pending) cache.remove(id);
      show(error);
    } catch {
      show(storageError);
    }
  }

  function refresh() {
    refreshNeeded = true;
    void sync();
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
      refreshNeeded = true;
      snapshot = {
        ...snapshot,
        error: "notesSyncError",
      };
      notify();
      retry = window.setTimeout(refresh, 30000);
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
    const reload = () => {
      try {
        rows = cache.read();
        show("", !navigator.onLine || rows.size > 0 || localStorage.getItem(key) !== null);
      } catch {
        show(storageError);
      }
    };
    const changed = (e: StorageEvent) => {
      if (cache.matches(e.key)) reload();
    };
    reload();
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", changed);
    return () => {
      controller?.abort();
      controller = undefined;
      window.clearTimeout(retry);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", changed);
    };
  }
  return { read: () => snapshot, subscribe, save, forgetSynced };
}
