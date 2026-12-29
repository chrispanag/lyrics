import { Fragment } from "react";

import { cn } from "@/lib/cn";
import { parseSegments, type SnippetSegment } from "@/lib/snippet";

function LyricLine({ segments }: { segments: SnippetSegment[] }) {
  return (
    <span className="flex items-center overflow-hidden whitespace-pre">
      {segments.map(({ text, highlighted }, index) => {
        if (highlighted) {
          return (
            <mark
              key={index}
              className="min-w-0 overflow-hidden text-ellipsis rounded-inline bg-highlight px-0.5 font-semibold leading-snug text-fg"
            >
              {text}
            </mark>
          );
        }
        const prefix = index === 0 && segments.length > 1;
        return (
          <span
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
        <Fragment key={index}>
          {index > 0 && "\n"}
          <LyricLine segments={line} />
        </Fragment>
      ))}
    </p>
  );
}
