import { useMessages } from "@/i18n/client";
import { useState } from "react";
import { Lock, Trash } from "lucide-react";
import { usePersonalNotes } from "@/api/personalNotes";
import { Button, ConfirmSheet, ErrorMessage, Sheet, Textarea } from "@/components/ui";
import type { Song } from "@/lib/types";

import { notesEl, notesEn } from "@/i18n/notes";

export default function NoteEditor({
  song,
  initial,
  onClose,
}: {
  song: Song;
  initial: string;
  onClose: () => void;
}) {
  const t = useMessages();
  const copy = t.locale === "el" ? notesEl : notesEn;
  const { notes, save, error: syncError } = usePersonalNotes();
  const [draft, setDraft] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  function commit(body: string) {
    if ((notes.find((note) => note.id === song.id)?.body ?? "") !== initial) {
      setError(copy.noteChanged);
      return;
    }
    const problem = save(song, body);
    if (problem) setError(t.notesStorageError);
    else onClose();
  }
  return (
    <>
      <Sheet open={!confirm} onClose={onClose} title={initial ? t.myNote : t.addNote}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim()) commit(draft.trim());
          }}
        >
          <p className="font-lyrics text-lg" lang={song.language}>
            {song.title}
          </p>
          <Textarea
            aria-label={copy.personalNote}
            autoFocus={!initial}
            dir="auto"
            maxLength={12000}
            rows={7}
            placeholder={copy.noteHint}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <p className="flex items-center gap-1.5 text-sm text-fg-tertiary">
            <Lock className="size-4" aria-hidden />
            {copy.onlyYou} · {t.availableOffline}
          </p>
          {(error || syncError) && (
            <ErrorMessage>{error || (syncError && t[syncError])}</ErrorMessage>
          )}
          <div className="flex items-center justify-between gap-2">
            {initial ? (
              <Button variant="ghost" type="button" onClick={() => setConfirm(true)}>
                <Trash aria-hidden className="size-4" />
                {copy.deleteNote}
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={onClose}>
                {t.cancel}
              </Button>
            )}
            <Button type="submit" disabled={!draft.trim()}>
              {copy.saveNote}
            </Button>
          </div>
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={copy.deleteNoteTitle}
        confirmLabel={copy.deleteNote}
        onConfirm={() => commit("")}
        error={error}
      >
        {copy.deleteNoteHint(song.title)}
      </ConfirmSheet>
    </>
  );
}
