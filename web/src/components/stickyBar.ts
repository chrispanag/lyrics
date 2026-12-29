import { type RefObject, useEffect } from "react";

import { cn } from "@/lib/cn";
import { useChromeScroll } from "@/lib/scrollChrome";

export function stickyBarClasses({
  phoneOnly = false,
  tucks = true,
}: {
  phoneOnly?: boolean;
  tucks?: boolean;
} = {}): string {
  return cn(
    phoneOnly ? "max-md:sticky-bar" : "sticky-bar",
    tucks && "max-md:chrome-follows max-md:chrome-slides-up",
  );
}

export function useStickyBar(
  ref: RefObject<HTMLElement | null>,
  { phoneOnly = false, tucks = true }: { phoneOnly?: boolean; tucks?: boolean } = {},
): void {
  useChromeScroll(tucks ? ref : null);

  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const root = document.documentElement.style;
    let published = "";
    const withdraw = () => {
      if (published !== "" && root.getPropertyValue("--sticky-header-height") === published) {
        root.removeProperty("--sticky-header-height");
      }
      published = "";
    };
    const observer = new ResizeObserver(() => {
      const height = bar.offsetHeight;
      if (height === 0) return;
      if (phoneOnly && getComputedStyle(bar).position !== "sticky") {
        withdraw();
        return;
      }
      published = `${height}px`;
      root.setProperty("--sticky-header-height", published);
    });
    observer.observe(bar, { box: "border-box" });
    return () => {
      observer.disconnect();
      withdraw();
    };
  }, [ref, phoneOnly]);
}
