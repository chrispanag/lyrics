"use client";

import { useEffect, useEffectEvent, useRef } from "react";

/**
 * Asks for more as the end of a list nears. Render it after the list only
 * while there is more to load and nothing is loading: it is remounted after
 * each page, and a fresh observer reports at once, so a screen tall enough to
 * show the whole page keeps loading until it is filled.
 *
 * The root is the list's own scroller when it has one — the catalog beside
 * the lyrics — and the viewport otherwise.
 */
/** How long the column's width holds still before the scroller is looked for again. */
const SETTLE_MS = 100;

export function InfiniteScrollTrigger({ onLoadMore }: { onLoadMore: () => void }) {
  const target = useRef<HTMLDivElement>(null);
  // An event, so a new callback each render does not restart the observer.
  const load = useEffectEvent(onLoadMore);

  useEffect(() => {
    const element = target.current;
    if (!element) return;

    let root: Element | null | undefined;
    let disconnect: (() => void) | undefined;

    const connect = () => {
      const next = scrollRoot(element);
      if (next === root) return;
      disconnect?.();
      root = next;
      disconnect = watchEnd(element, root, () => load());
    };

    connect();
    // The content column's width is what decides whether the list scrolls
    // inside itself. Resizing the window changes it without a remount, every
    // frame while the edge is dragged, so the walk waits for the width to
    // settle. A height change, such as a page loading, is not
    // a reason to look again.
    const box = element.closest("main") ?? document.documentElement;
    let width: number | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const watch = new ResizeObserver(([entry]) => {
      const next = entry?.contentRect.width;
      if (next === undefined || next === width) return;
      // The first report is the size `connect` above already walked at.
      const first = width === undefined;
      width = next;
      if (first) return;
      clearTimeout(settle);
      settle = setTimeout(connect, SETTLE_MS);
    });
    watch.observe(box);
    return () => {
      clearTimeout(settle);
      disconnect?.();
      watch.disconnect();
    };
  }, []);

  return <div ref={target} aria-hidden className="h-px" />;
}

/** Fill a tall viewport immediately, but only fetch ahead once the list scrolls. */
function watchEnd(element: Element, root: Element | null, load: () => void) {
  const scroller = root ?? window;
  const scrolled = () => (root?.scrollTop ?? window.scrollY) > 0;
  let observer: IntersectionObserver | undefined;

  const observe = (ahead: boolean) => {
    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries, current) => {
        if (current === observer && entries.some((entry) => entry.isIntersecting)) load();
      },
      { root, rootMargin: ahead ? "0px 0px 320px" : "0px" },
    );
    observer.observe(element);
  };
  const onScroll = () => {
    if (!scrolled()) return;
    scroller.removeEventListener("scroll", onScroll);
    observe(true);
  };

  // Later pages remount the trigger with the list already scrolled.
  const ahead = scrolled();
  observe(ahead);
  if (!ahead) scroller.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    scroller.removeEventListener("scroll", onScroll);
    observer?.disconnect();
    observer = undefined;
  };
}

/** The nearest ancestor that scrolls, or none when the page itself does. */
function scrollRoot(element: HTMLElement): Element | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}
