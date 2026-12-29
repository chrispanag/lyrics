import { useMessages } from "@/i18n/client";
import { SquarePlay } from "lucide-react";
import type { ComponentProps } from "react";

import { buttonClasses } from "@/components/buttonStyles";
import { watchUrl } from "@/lib/youtubeLinks";

export function WatchOnYouTube({
  videoId,
  className,
  ...rest
}: { videoId: string } & Omit<ComponentProps<"a">, "href" | "target" | "rel" | "children">) {
  const t = useMessages();

  return (
    <a
      {...rest}
      href={watchUrl(videoId)}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonClasses("secondary", "sm", className)}
    >
      <SquarePlay aria-hidden className="size-4" />
      {t.watchYoutube} <span className="sr-only">{t.newTab}</span>
    </a>
  );
}
