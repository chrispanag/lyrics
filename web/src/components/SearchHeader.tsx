"use client";

import { type ReactNode, useRef } from "react";

import { cn } from "@/lib/cn";
import { stickyBarClasses, useStickyBar } from "./stickyBar";
import { contentWidth } from "./Page";

export const headerBarPadding = "px-4 py-3";

const headerColumn = cn("mx-auto", contentWidth, headerBarPadding);

export function SearchHeader({
  children,
  trailing,
  below,
  pinned,
}: {
  children: ReactNode;
  trailing?: ReactNode;
  below?: ReactNode;
  pinned?: boolean | undefined;
}) {
  return (
    <StickyHeader pinned={pinned}>
      <div className={headerColumn}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{children}</div>
          {trailing && <div className="shrink-0">{trailing}</div>}
        </div>
        {below}
      </div>
    </StickyHeader>
  );
}

export function ToolbarHeader({ children }: { children: ReactNode }) {
  return (
    <StickyHeader>
      <div className={headerColumn}>
        <div className="flex h-12 items-center gap-2">{children}</div>
      </div>
    </StickyHeader>
  );
}

export function StickyHeader({
  children,
  pinned,
}: {
  children: ReactNode;
  pinned?: boolean | undefined;
}) {
  const ref = useRef<HTMLElement>(null);
  useStickyBar(ref, { tucks: !pinned });

  return (
    <header ref={ref} data-sticky-header className={stickyBarClasses({ tucks: !pinned })}>
      {children}
    </header>
  );
}
