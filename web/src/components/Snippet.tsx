import { Fragment } from "react";

import { parseSegments } from "@/lib/snippet";

export function Snippet({ text, className }: { text: string; className?: string }) {
  return (
    <p className={className}>
      {parseSegments(text).map((segment, index) => (
        <Fragment key={index}>
          {segment.highlighted ? (
            <mark className="rounded-inline bg-highlight px-0.5 font-medium text-fg">
              {segment.text}
            </mark>
          ) : (
            segment.text
          )}
        </Fragment>
      ))}
    </p>
  );
}
