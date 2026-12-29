import { searchMatch } from "./cardStyles";
import { cn } from "@/lib/cn";
import { parseSegments, type SnippetSegment } from "@/lib/snippet";

/** Keep each hit visible by shrinking the words between hits first. Clip
 * a long prefix from the left, preserving its natural reading order. */
function LyricLine({ segments }: { segments: SnippetSegment[] }) {
  return (
    <span className="flex items-center overflow-hidden whitespace-pre">
      {segments.map(({ text, highlighted }, index) => {
        if (highlighted) {
          return (
            <mark
              // biome-ignore lint/suspicious/noArrayIndexKey: segments are stateless and always in source order.
              key={index}
              className={cn("min-w-0 overflow-hidden text-ellipsis", searchMatch)}
            >
              {text}
            </mark>
          );
        }
        const prefix = index === 0 && segments.length > 1;
        // Let long context yield space before short words, and both
        // before matches. Even the marks can shrink on a narrow phone.
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are stateless and always in source order.
            key={index}
            dir={prefix ? "rtl" : undefined}
            className={cn(
              "overflow-hidden text-ellipsis",
              text.length > 10 ? "shrink-[10000]" : "shrink-[100]",
            )}
          >
            {prefix ? <bdi dir="ltr">{text.replace(/ $/, "\u00a0")}</bdi> : text}
          </span>
        );
      })}
    </span>
  );
}

export function Snippet({ text, compact = false }: { text: string; compact?: boolean }) {
  const lines = text
    .trim()
    .split(/[\r\n]+/)
    .map((line) => parseSegments(line.trim()));
  // Prefer the first line with the most marked words in either search view.
  const scores = lines.map((line) => line.filter((part) => part.highlighted).length);
  const best = scores.indexOf(Math.max(...scores));
  return (
    <p className={cn("text-fg-secondary", compact ? "mt-0.5 text-[0.8125rem]" : "mt-1 text-sm")}>
      <LyricLine segments={lines[best] ?? []} />
    </p>
  );
}
