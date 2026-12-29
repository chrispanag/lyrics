import { searchMatch } from "./cardStyles";
import { cn } from "@/lib/cn";
import { parseSegments, type SnippetSegment } from "@/lib/snippet";

function LyricLine({ segments }: { segments: SnippetSegment[] }) {
  return (
    <span className="flex items-center overflow-hidden whitespace-pre">
      {segments.map(({ text, highlighted }, index) => {
        if (highlighted) {
          return (
            <mark key={index} className={cn("min-w-0 overflow-hidden text-ellipsis", searchMatch)}>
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
  return (
    <p className={cn("text-fg-secondary", compact ? "mt-0.5 text-[0.8125rem]" : "mt-1 text-sm")}>
      <LyricLine segments={lines[best] ?? []} />
    </p>
  );
}
