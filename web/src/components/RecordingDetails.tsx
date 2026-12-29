import { useMessages } from "@/i18n/client";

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

export function RecordingNotes({ notes }: { notes: string }) {
  return <p className="mt-1 whitespace-pre-line text-sm text-fg-muted">{notes}</p>;
}
