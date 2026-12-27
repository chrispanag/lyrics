import { Fragment } from "react";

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
              className="min-w-0 overflow-hidden text-ellipsis rounded-inline bg-highlight px-0.5 font-semibold leading-snug text-fg"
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
  // A verse can match on several lines. Anchor on the most hits, then
  // prefer an adjacent matching line over an unmarked line of context.
  const scores = lines.map((line) => line.filter((part) => part.highlighted).length);
  const best = scores.indexOf(Math.max(...scores));
  const start =
    compact || best === 0 || (scores[best + 1] ?? 0) > (scores[best - 1] ?? 0) ? best : best - 1;
  return (
    <p
      className={cn(
        "border-l-2 border-line-accent font-lyrics leading-relaxed text-fg-tertiary",
        compact ? "mt-2 pl-2.5 text-base" : "mt-2.5 pl-3 text-lg",
      )}
    >
      {lines.slice(start, start + (compact ? 1 : 2)).map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: stateless lines in a fixed one- or two-line excerpt.
        <Fragment key={index}>
          {index > 0 && "\n"}
          <LyricLine segments={line} />
        </Fragment>
      ))}
    </p>
  );
}
