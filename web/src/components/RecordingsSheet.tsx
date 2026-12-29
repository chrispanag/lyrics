import { useMessages } from "@/i18n/client";
import { PersonLinks } from "@/components/PersonLinks";
import { Sheet } from "@/components/ui";
import { WatchOnYouTube } from "@/components/WatchOnYouTube";
import type { Recording } from "@/lib/types";

import { FirstRecordingBadge, RecordingNotes } from "./RecordingDetails";

export function RecordingList({
  recordings,
  language,
  onNavigate,
}: {
  recordings: Recording[];
  language: string;
  onNavigate?: (() => void) | undefined;
}) {
  const t = useMessages();

  return (
    <ul className="divide-y divide-line">
      {recordings.map((recording) => {
        const hasPerformers = recording.performers.length > 0;
        const hasOwnText = hasPerformers || recording.label !== null;

        return (
          <li key={recording.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0" lang={language}>
                {hasPerformers ? (
                  <p className="font-medium">
                    <PersonLinks people={recording.performers} onNavigate={onNavigate} />
                  </p>
                ) : (
                  <p className="font-medium">
                    {recording.label ?? recording.release_year ?? (
                      <span lang={t.locale}>{t.recording}</span>
                    )}
                  </p>
                )}
                {recording.label && hasPerformers && (
                  <p className="text-sm text-fg-muted">{recording.label}</p>
                )}
                {recording.is_first && (
                  <p className="mt-1">
                    <FirstRecordingBadge />
                  </p>
                )}
                {recording.notes && <RecordingNotes notes={recording.notes} />}
              </div>

              {recording.release_year !== null && hasOwnText && (
                <p className="shrink-0 text-sm text-fg-muted">{recording.release_year}</p>
              )}
            </div>

            {recording.youtube_video_id && (
              <WatchOnYouTube videoId={recording.youtube_video_id} className="mt-2" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function RecordingsSheet({
  recordings,
  language,
  open,
  onClose,
}: {
  recordings: Recording[];
  language: string;
  open: boolean;
  onClose: () => void;
}) {
  const t = useMessages();

  return (
    <Sheet open={open} onClose={onClose} title={t.recordings}>
      <RecordingList recordings={recordings} language={language} onNavigate={onClose} />
    </Sheet>
  );
}
