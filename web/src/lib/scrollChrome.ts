import { type RefObject, useEffect } from "react";

export const CHROME_TUCKED_ATTRIBUTE = "data-chrome-tucked";

export const CHROME_PROGRESS_PROPERTY = "--chrome-scroll-progress";

export const CHROME_SCRUBBING_ATTRIBUTE = "data-chrome-scrubbing";

const RANGE_PX = 40;

const TURN_PX = 8;
const TURN = TURN_PX / RANGE_PX;

const SETTLE_MS = 150;

let tucked = false;
let progress = 0;
let scrubbing = false;
let lastY = 0;
let goingDown = false;
let turnY = 0;
let touching = false;
let settleTimer: ReturnType<typeof setTimeout> | undefined;
const followers = new Set<HTMLElement>();

function draw(bar: HTMLElement): void {
  bar.style.setProperty(CHROME_PROGRESS_PROPERTY, String(progress));
  bar.toggleAttribute(CHROME_SCRUBBING_ATTRIBUTE, scrubbing);
}

function drawAll(): void {
  document.documentElement.toggleAttribute(CHROME_TUCKED_ATTRIBUTE, tucked);
  for (const bar of followers) draw(bar);
}

let framePending = false;

function drawNextFrame(): void {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(() => {
    framePending = false;
    drawAll();
  });
}

function pastEdge(y: number): boolean {
  if (y < 0) return true;
  const end = document.documentElement.scrollHeight - window.innerHeight;
  return end > 0 && y > end;
}

function onScroll(): void {
  const y = window.scrollY;
  if (pastEdge(y)) return;
  const prevY = lastY;
  const dy = y - prevY;
  lastY = y;
  if (dy === 0) return;
  if (goingDown ? y > turnY : y < turnY) turnY = y;
  else if (Math.abs(y - turnY) >= TURN_PX) {
    goingDown = !goingDown;
    turnY = y;
  }

  const next =
    dy > 0
      ? Math.min(1, progress + dy / RANGE_PX)
      : Math.max(0, Math.min((progress * y) / prevY, progress + dy / RANGE_PX));
  if (next >= 1) tucked = true;
  else if (next === 0 || (!goingDown && next <= 1 - TURN)) tucked = false;

  if (next !== progress) {
    progress = next;
    scrubbing = true;
    drawNextFrame();
  }
  if (scrubbing) scheduleSettle();
}

function settle(): void {
  clearTimeout(settleTimer);
  if (!scrubbing) return;
  const next = goingDown ? progress >= 0.5 : progress > 1 - TURN;
  tucked = next;
  progress = Number(next);
  scrubbing = false;
  drawAll();
}

function scheduleSettle(): void {
  clearTimeout(settleTimer);
  if (!touching) settleTimer = setTimeout(settle, SETTLE_MS);
}

function onScrollEnd(): void {
  if (!touching) settle();
}

function onTouchStart(): void {
  touching = true;
  clearTimeout(settleTimer);
}

function onTouchEnd(event: Event): void {
  touching = "touches" in event && (event as TouchEvent).touches.length > 0;
  scheduleSettle();
}

const listeners: [string, (event: Event) => void][] = [
  ["scroll", onScroll],
  ["scrollend", onScrollEnd],
  ["touchstart", onTouchStart],
  ["touchend", onTouchEnd],
  ["touchcancel", onTouchEnd],
];

export function revealChrome(): void {
  clearTimeout(settleTimer);
  lastY = Math.max(0, window.scrollY);
  turnY = lastY;
  progress = 0;
  scrubbing = false;
  tucked = false;
  drawAll();
}

function register(bar: HTMLElement): () => void {
  if (followers.size === 0) {
    touching = false;
    framePending = false;
    revealChrome();
    for (const [type, listener] of listeners) {
      window.addEventListener(type, listener, { passive: true });
    }
  }
  followers.add(bar);
  draw(bar);
  return () => {
    followers.delete(bar);
    bar.style.removeProperty(CHROME_PROGRESS_PROPERTY);
    bar.removeAttribute(CHROME_SCRUBBING_ATTRIBUTE);
    if (followers.size > 0) return;
    for (const [type, listener] of listeners) window.removeEventListener(type, listener);
    revealChrome();
  };
}

export function useChromeScroll(bar: RefObject<HTMLElement | null> | null): void {
  useEffect(() => {
    const element = bar?.current;
    return element ? register(element) : undefined;
  }, [bar]);
}

export function scrollToTop(): void {
  window.scrollTo({ top: 0 });
  revealChrome();
}
