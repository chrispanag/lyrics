"use client";

import { createContext, useContext } from "react";
import type { Song } from "@/lib/types";

export type SongHeader = Pick<Song, "id" | "slug" | "title" | "language">;
export type PersonalNote = SongHeader & { body: string; rejected?: boolean };
export type NoteError = "" | "notesStorageError" | "notesSyncError" | "notesRejected";
export type Snapshot = {
  byId: ReadonlyMap<string, PersonalNote>;
  notes: PersonalNote[];
  error: NoteError;
  pending: boolean;
  ready: boolean;
};
export const empty: Snapshot = {
  byId: new Map(),
  notes: [],
  error: "",
  pending: false,
  ready: false,
};

export const storageError = "notesStorageError";
export const noNotes = { ...empty, save: (_song: SongHeader, _body: string) => storageError };
export const NotesContext = createContext(noNotes);

export function usePersonalNotes() {
  return useContext(NotesContext);
}
