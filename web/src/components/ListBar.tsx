"use client";

import type { ReactNode } from "react";

import { BackButton } from "./BackButton";
import { ReaderPane } from "./ReaderSplit";
import { ToolbarHeader } from "./SearchHeader";
import { Skeleton } from "./ui";
import { useSongOpen } from "@/lib/catalogPane";

export function ListBar({ actions }: { actions?: ReactNode }) {
  const songOpen = useSongOpen();
  return (
    <ToolbarHeader>
      <BackButton {...(songOpen && { className: "@3xl/app:hidden" })} />
      {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
    </ToolbarHeader>
  );
}

export function ListSkeleton() {
  return (
    <ReaderPane header={<ListBar />}>
      <div className="space-y-3">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-14 w-full" />
      </div>
    </ReaderPane>
  );
}
