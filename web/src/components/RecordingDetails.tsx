import { useMessages } from "@/i18n/client";

/**
 * The mark a recording carries when it is the first, in the sheet and on a song
 * with only one. The brand ramp stops at 900, so no `brand-950` here. It keeps the
 * interface language even inside the song’s own language block.
 */
export function FirstRecordingBadge() {
  const t = useMessages();

  return (
    <span
      lang={t.locale}
      className="rounded-full bg-accent-subtle px-2 py-0.5 text-xs font-medium text-fg-accent-subtle"
    >
      {t.firstRecording}
    </span>
  );
}

/** A recording's notes, with the contributor's own line breaks. */
export function RecordingNotes({ notes }: { notes: string }) {
  return <p className="mt-1 whitespace-pre-line text-sm text-fg-muted">{notes}</p>;
}
