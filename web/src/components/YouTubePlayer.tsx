"use client";

import { useMessages } from "@/i18n/client";
import { useEffect, useRef } from "react";

import { embedUrl } from "@/lib/youtubeLinks";

export function YouTubePlayer({ videoId, title }: { videoId: string; title: string }) {
  const t = useMessages();

  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    frame.current?.focus();
  }, []);

  return (
    <div className="relative aspect-video overflow-hidden rounded-control bg-muted">
      <iframe
        ref={frame}
        src={embedUrl(videoId)}
        title={t.youtubeTitle(title)}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="absolute inset-0 size-full border-0 focus-visible:-outline-offset-4"
      />
    </div>
  );
}
