import type { ReactNode } from "react";

import { sheetChrome, sheetFrame } from "@/components/cardStyles";
import { cn } from "@/lib/cn";

const FRAME = cn("@3xl/app:flex @3xl/app:min-h-dvh @3xl/app:flex-col", sheetFrame);
const SHEET = cn("@3xl/app:flex-1", sheetChrome);

export function PlainSheet({ children }: { children: ReactNode }) {
  return (
    <div className={FRAME}>
      <div aria-hidden className="pt-safe md:hidden" />
      <div className={SHEET}>{children}</div>
    </div>
  );
}
