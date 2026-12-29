import { useMessages } from "@/i18n/client";
import { type RefObject, useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/cn";
import type { ListPosition, ListStep } from "@/lib/listContext";
import { FIELDS, modalIsOpen } from "@/lib/modal";
import { startsClearOfEdges, swipeDirection } from "@/lib/swipe";
import { Link, useRouter } from "@/lib/navigation";

function ListPageTurn({ position }: { position: ListPosition }) {
  const t = useMessages();

  const { previous, next } = position;
  if (!previous && !next) return null;

  return (
    <nav
      aria-label={t.songNavigation}
      className="mt-12 grid grid-cols-2 gap-4 border-t border-line pt-3"
    >
      {previous && <PageTurn step={previous} back />}
      {next && <PageTurn step={next} />}
    </nav>
  );
}

function PageTurn({ step, back }: { step: ListStep; back?: boolean | undefined }) {
  const t = useMessages();

  const Icon = back ? ChevronLeft : ChevronRight;
  return (
    <Link
      href={step.href}
      replace
      className={cn(
        "group flex min-w-0 flex-col gap-0.5 rounded-control py-2",
        back ? "items-start text-left" : "col-start-2 items-end text-right",
      )}
    >
      <span
        className={cn(
          "flex items-center gap-0.5 text-sm text-fg-tertiary",
          !back && "flex-row-reverse",
        )}
      >
        <Icon aria-hidden className="size-4" />
        {back ? t.previous : t.next}
      </span>{" "}
      <span
        lang={step.song.language}
        className="max-w-full truncate font-lyrics text-lg font-semibold text-fg transition-colors group-hover:text-fg-accent"
      >
        {step.song.title}
      </span>
    </Link>
  );
}

export default function ListSongNav({
  position,
  surface,
}: {
  position: ListPosition;
  surface: RefObject<HTMLElement | null>;
}) {
  const previousHref = position.previous?.href;
  const nextHref = position.next?.href;
  useArrowKeyPaging(previousHref, nextHref);
  usePrefetchedSteps(previousHref, nextHref);
  useSwipePaging(previousHref, nextHref, surface);
  return <ListPageTurn position={position} />;
}

function usePrefetchedSteps(previousHref: string | undefined, nextHref: string | undefined) {
  const { prefetch } = useRouter();
  useEffect(() => {
    if (previousHref) prefetch(previousHref);
    if (nextHref) prefetch(nextHref);
  }, [prefetch, previousHref, nextHref]);
}

const INTERACTIVE = `a, button, label, iframe, [role="button"], ${FIELDS}`;

function useSwipePaging(
  previousHref: string | undefined,
  nextHref: string | undefined,
  surface: RefObject<HTMLElement | null>,
): void {
  const router = useRouter();

  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    if (!previousHref && !nextHref) return;

    let from: { x: number; y: number; at: number; selected: string } | null = null;

    const forget = () => {
      from = null;
    };

    const onStart = (event: TouchEvent) => {
      from = null;

      const touch = event.touches.length === 1 ? event.touches[0] : undefined;
      if (!touch) return;
      if (!startsClearOfEdges(touch.clientX, window.innerWidth)) return;

      if (modalIsOpen()) return;

      if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;

      from = {
        x: touch.clientX,
        y: touch.clientY,
        at: event.timeStamp,
        selected: selectedText(),
      };
    };

    const onMove = (event: TouchEvent) => {
      if (event.touches.length > 1) forget();
    };

    const onEnd = (event: TouchEvent) => {
      const start = from;
      from = null;
      if (!start) return;

      const touch = event.changedTouches[0];
      if (!touch) return;

      if (selectedText() !== start.selected) return;

      const direction = swipeDirection(
        touch.clientX - start.x,
        touch.clientY - start.y,
        event.timeStamp - start.at,
      );
      if (!direction) return;

      const href = direction === "next" ? nextHref : previousHref;
      if (!href) return;

      router.replace(href);
    };

    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: true });
    element.addEventListener("touchend", onEnd, { passive: true });
    element.addEventListener("touchcancel", forget, { passive: true });

    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", forget);
    };
  }, [router, nextHref, previousHref, surface]);
}

function selectedText(): string {
  return window.getSelection()?.toString() ?? "";
}

function useArrowKeyPaging(previousHref: string | undefined, nextHref: string | undefined): void {
  const router = useRouter();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

      const target = event.target;
      if (target instanceof HTMLElement && target.closest(FIELDS)) return;
      if (modalIsOpen()) return;

      const href = event.key === "ArrowLeft" ? previousHref : nextHref;
      if (!href) return;

      event.preventDefault();
      router.replace(href);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router, nextHref, previousHref]);
}
