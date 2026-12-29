import { apiFetch, isNotFound } from "@/api/client";
import {
  empty,
  storageError,
  type PersonalNote,
  type SongHeader,
  type NoteError,
} from "./personalNotes";

type LocalNote = PersonalNote & { pending?: boolean };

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

  function forgetSynced() {
    if (!owner) return;
    try {
      const queued = local().filter((n) => n.pending);
      if (queued.length) localStorage.setItem(key, JSON.stringify(queued));
      else localStorage.removeItem(key);
    } catch {}
  }

  function show(rows: LocalNote[], error: NoteError = "", ready = true) {
    snapshot = {
      ready,
      notes: rows
        .filter((n) => n.body)
        .sort((a, b) => a.title.localeCompare(b.title, "el") || a.id.localeCompare(b.id)),
      pending: rows.some((n) => n.pending),
      error,
    };
    notify();
  }

  function write(rows: LocalNote[]) {
    const value = JSON.stringify(rows);
    if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
    show(rows);
  }

  function save({ id, title, slug, language }: SongHeader, body: string) {
    if (!owner) return storageError;
    try {
      write([
        ...local().filter((n) => n.id !== id),
        { id, title, slug, language, body, pending: true },
      ]);
    } catch {
      return storageError;
    }
    void sync();
    return "";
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
      const pending = local().filter((n) => n.pending);
      for (const note of pending) {
        if (signal.aborted) return;
        let missing = false;
        const endpoint = `${url}/${encodeURIComponent(note.id)}`;
        try {
          await apiFetch(endpoint, {
            method: note.body ? "PUT" : "DELETE",
            body: note.body ? { body: note.body } : undefined,
            signal,
          });
        } catch (error) {
          if (!isNotFound(error)) throw error;
          missing = true;
        }
        if (signal.aborted) return;
        const rows = local();
        const current = rows.find((n) => n.id === note.id);
        if (current?.pending && current.body === note.body) {
          if (missing) current.body = "";
          delete current.pending;
          write(rows.filter((n) => n.body || n.pending));
        }
      }
      const before = localStorage.getItem(key);
      const remote = await apiFetch<PersonalNote[]>(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      });
      if (signal.aborted) return;
      if (localStorage.getItem(key) !== before) {
        again = true;
        return;
      }
      const queued = local().filter((n) => n.pending);
      const ids = new Set(queued.map((n) => n.id));
      const merged = [...remote.filter((n) => !ids.has(n.id)), ...queued];
      try {
        write(merged);
      } catch {
        show(merged, storageError);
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
