import { ChevronRight, NotebookPen } from "lucide-react";
import { usePersonalNotes } from "@/api/personalNotes";
import { litFill } from "@/components/cardStyles";
import { VisibilityTag } from "@/components/ListView";
import { linkClasses } from "@/components/textStyles";
import { ErrorMessage, EmptyState } from "@/components/ui";
import { useListMessages } from "@/i18n/lists";
import { cn } from "@/lib/cn";
import { NOTES_LIST_ID, songRefFromPath, songHref, songMatchesRef } from "@/lib/listContext";
import { Link, usePathname } from "@/lib/navigation";

export default function MemberNotes() {
  const t = useListMessages();
  const ref = songRefFromPath(usePathname());
  const { notes: rows, error, pending } = usePersonalNotes();
  const notes = [...rows].sort(
    (a, b) => a.title.localeCompare(b.title, "el") || a.id.localeCompare(b.id),
  );
  return (
    <>
      <div className="mt-3 mb-4 flex flex-wrap items-center gap-2 text-sm text-fg-tertiary">
        {t.songCount(notes.length)} · {pending ? t.notesPending : t.availableOffline}{" "}
        <VisibilityTag isPublic={false} />
      </div>
      {error && <ErrorMessage>{t[error]}</ErrorMessage>}
      {!notes.length && !error && (
        <EmptyState
          icon={<NotebookPen aria-hidden className="size-10" />}
          title={t.noPersonalNotes}
          description={t.notesEmptyHint}
          action={
            <Link className={linkClasses("accent")} href="/">
              {t.browseSongs}
            </Link>
          }
        />
      )}
      <ul className="divide-y divide-line">
        {notes.map((note) => (
          <li key={note.id}>
            <Link
              href={songHref(note, NOTES_LIST_ID)}
              aria-current={ref && songMatchesRef(note, ref) ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-control px-2 py-3",
                litFill(Boolean(ref && songMatchesRef(note, ref))),
              )}
            >
              <span className="min-w-0 flex-1">
                <span
                  className="block truncate font-lyrics text-xl font-semibold"
                  lang={note.language}
                >
                  {note.title}
                </span>
                <span className="block truncate text-sm text-fg-tertiary" dir="auto">
                  {note.rejected && <strong>{t.notesPending} · </strong>}
                  {note.body}
                </span>
              </span>
              <ChevronRight className="size-4 text-fg-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
