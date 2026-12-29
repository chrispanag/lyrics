import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export const contentWidth = "max-w-3xl";

const PAGE_WIDTHS = {
  content: contentWidth,
  form: "max-w-2xl",
} as const;

export function Page({
  width,
  children,
}: {
  width: keyof typeof PAGE_WIDTHS;
  children: ReactNode;
}) {
  return <div className={cn("mx-auto px-4 py-6", PAGE_WIDTHS[width])}>{children}</div>;
}
