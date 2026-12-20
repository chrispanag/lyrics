"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/auth/useAuth";
import { NotesContext, noNotes } from "./personalNotes";

export function PersonalNotesProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const owner = !loading && user?.email_verified_at ? user.id : null;
  const [data, setData] = useState<{ owner: string; value: typeof noNotes }>();
  const previous = useRef<() => void>(null);
  useEffect(() => {
    previous.current?.();
    previous.current = null;
    if (!owner) return;
    let closed = false;
    let stop: (() => void) | undefined;
    void import("./notesStore")
      .then(({ createNotesStore }) => {
        if (closed) return;
        const store = createNotesStore(owner);
        previous.current = store.forgetSynced;
        stop = store.subscribe(() =>
          setData({ owner, value: { ...store.read(), save: store.save } }),
        );
      })
      .catch(() => {
        if (!closed) setData({ owner, value: { ...noNotes, error: "notesSyncError" } });
      });
    return () => {
      closed = true;
      stop?.();
    };
  }, [owner]);
  return (
    <NotesContext value={data?.owner === owner ? data.value : noNotes}>{children}</NotesContext>
  );
}
