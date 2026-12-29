import { useMessages } from "@/i18n/client";
import { Lock, NotebookPen, Pencil } from "lucide-react";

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
