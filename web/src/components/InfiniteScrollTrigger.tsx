"use client";

import { useEffect, useEffectEvent, useRef } from "react";

const SETTLE_MS = 100;

export function InfiniteScrollTrigger({ onLoadMore }: { onLoadMore: () => void }) {
  const target = useRef<HTMLDivElement>(null);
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
    const box = element.closest("main") ?? document.documentElement;
    let width: number | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const watch = new ResizeObserver(([entry]) => {
      const next = entry?.contentRect.width;
      if (next === undefined || next === width) return;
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

  const ahead = scrolled();
  observe(ahead);
  if (!ahead) scroller.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    scroller.removeEventListener("scroll", onScroll);
    observer?.disconnect();
    observer = undefined;
  };
}

function scrollRoot(element: HTMLElement): Element | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}
