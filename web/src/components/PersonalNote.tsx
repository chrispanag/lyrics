import { useMessages } from "@/i18n/client";
import { useState } from "react";
import { Lock, NotebookPen, Pencil, Trash } from "lucide-react";
import { usePersonalNotes } from "@/api/personalNotes";
import { Button, ConfirmSheet, ErrorMessage, Sheet, Textarea } from "@/components/ui";
import type { Song } from "@/lib/types";

export function AddNote({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  const t = useMessages();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm font-medium text-fg-accent hover:bg-accent-subtle disabled:opacity-60"
    >
      <NotebookPen aria-hidden className="size-4" />
      {t.addNote}
    </button>
  );
}

export function NotePreview({ body, onClick }: { body: string; onClick: () => void }) {
  const t = useMessages();
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ borderInlineStart: "2px solid var(--line-accent)" }}
      className="mb-4 flex min-h-11 w-full items-center gap-3 py-1 px-3 text-left hover:bg-subtle"
    >
      <span className="min-w-0 flex-1">
        <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-fg-accent">
          <Lock aria-hidden className="size-3" />
          {t.myNote}
        </span>{" "}
        <span
          dir="auto"
          className="line-clamp-2 text-sm leading-relaxed whitespace-pre-line wrap-anywhere"
        >
          {body}
        </span>
      </span>
      <Pencil aria-hidden className="size-4 shrink-0 text-fg-tertiary" />
    </button>
  );
}

export function NoteEditor({
  song,
  initial,
  onClose,
}: {
  song: Song;
  initial: string;
  onClose: () => void;
}) {
  const t = useMessages();
  const { notes, save, error: syncError } = usePersonalNotes();
  const [draft, setDraft] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  function commit(body: string) {
    if ((notes.find((note) => note.id === song.id)?.body ?? "") !== initial) {
      setError(t.noteChanged);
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
            aria-label={t.personalNote}
            autoFocus={!initial}
            dir="auto"
            maxLength={12000}
            rows={7}
            placeholder={t.noteHint}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <p className="flex items-center gap-1.5 text-sm text-fg-tertiary">
            <Lock className="size-4" aria-hidden />
            {t.onlyYou} · {t.availableOffline}
          </p>
          {(error || syncError) && (
            <ErrorMessage>{error || (syncError && t[syncError])}</ErrorMessage>
          )}
          <div className="flex items-center justify-between gap-2">
            {initial ? (
              <Button variant="ghost" type="button" onClick={() => setConfirm(true)}>
                <Trash aria-hidden className="size-4" />
                {t.deleteNote}
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={onClose}>
                {t.cancel}
              </Button>
            )}
            <Button type="submit" disabled={!draft.trim()}>
              {t.saveNote}
            </Button>
          </div>
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t.deleteNoteTitle}
        confirmLabel={t.deleteNote}
        onConfirm={() => commit("")}
        error={error}
      >
        {t.deleteNoteHint(song.title)}
      </ConfirmSheet>
    </>
  );
}
