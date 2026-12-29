"use client";

import { useCommon } from "@/i18n/common";
import {
  type ComponentPropsWithoutRef,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { sheetChrome, sheetFrame } from "@/components/cardStyles";
import { contentWidth } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { catalogView, isCatalogHome } from "@/lib/browse";
import { SongOpenContext, useSongOpen } from "@/lib/catalogPane";
import { cn } from "@/lib/cn";
import { songRefFromPath } from "@/lib/listContext";
import { usePathname, useSearchParams } from "@/lib/navigation";

const SHEET = cn(
  "@3xl/app:flex @3xl/app:min-h-0 @3xl/app:flex-col @3xl/app:overflow-hidden",
  sheetChrome,
);

const FRAME = cn(
  "reader-frame @3xl/app:flex @3xl/app:h-dvh @3xl/app:gap-(--sheet-inset)",
  sheetFrame,
);

export function ReaderSplit({ catalog, children }: { catalog: ReactNode; children: ReactNode }) {
  const t = useCommon();

  const pathname = usePathname();
  const onSong = songRefFromPath(pathname) !== null;
  const frame = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(!onSong);
  if (!onSong && !seen) setSeen(true);

  useLayoutEffect(() => {
    const frameEl = frame.current;
    const root = document.documentElement;
    if (!frameEl) return;
    if (!performance.getEntriesByName("songfolio-reader-mounted").length)
      performance.mark("songfolio-reader-mounted");
    const column = frameEl.closest("main") ?? frameEl.parentElement;
    const apply = () => {
      const panes = getComputedStyle(frameEl).display === "flex";
      root.classList.toggle("reader-panes", panes);
      if (panes) setSeen(true);
    };
    apply();
    const observer = new ResizeObserver(apply);
    if (column) observer.observe(column);
    return () => {
      observer.disconnect();
      root.classList.remove("reader-panes");
    };
  }, []);

  const params = useSearchParams();
  const home = pathname === "/" && isCatalogHome(catalogView(params));
  const readingPane = (
    <div
      className={cn(
        SHEET,
        "@3xl/app:min-w-0 @3xl/app:flex-1",
        home ? "@3xl/app:order-last" : !onSong && "@max-3xl/app:hidden",
      )}
    >
      {children}
    </div>
  );

  return (
    <div ref={frame} className={FRAME}>
      {home && readingPane}
      <section
        aria-label={t.songs}
        className={cn(
          SHEET,
          "@3xl/app:w-80 @3xl/app:shrink-0 @5xl/app:w-96",
          onSong && "@max-3xl/app:hidden",
        )}
      >
        {seen && <SongOpenContext value={onSong}>{catalog}</SongOpenContext>}
      </section>
      {!home && readingPane}
    </div>
  );
}

export function ReaderPane({
  header,
  masthead,
  title,
  children,
}: {
  header: ReactNode;
  masthead?: ReactNode;
  title?: string | undefined;
  children: ReactNode;
}) {
  const songOpen = useSongOpen();
  return (
    <div className="@3xl/app:flex @3xl/app:min-h-0 @3xl/app:flex-1 @3xl/app:flex-col">
      {!songOpen && <PageTitle name={title} />}
      {masthead && <Masthead>{masthead}</Masthead>}
      <div className="contents @3xl/app:block @3xl/app:shrink-0">{header}</div>
      <div className="@3xl/app:min-h-0 @3xl/app:flex-1 @3xl/app:overflow-y-auto @3xl/app:overscroll-y-contain">
        <div className={cn("mx-auto px-4 py-4", contentWidth)}>{children}</div>
      </div>
    </div>
  );
}

export function Masthead({ children, home = false }: { children: ReactNode; home?: boolean }) {
  const masthead = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = masthead.current;
    const line = mark.current;
    if (!box || !line) return;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      box.toggleAttribute("data-masthead-showing", Boolean(entry?.isIntersecting));
    });
    observer.observe(line);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={masthead}
      data-masthead-showing=""
      data-home-intro={home ? "" : undefined}
      className={cn(
        "relative pt-safe -mb-[env(safe-area-inset-top)]",
        home ? "@3xl/app:my-auto" : "@3xl/app:hidden",
      )}
    >
      <div className={cn("mx-auto px-4", contentWidth)}>{children}</div>
      <div
        ref={mark}
        aria-hidden
        className="absolute inset-x-0 bottom-[env(safe-area-inset-top)] h-px"
      />
    </div>
  );
}

export function PaneHeading(props: ComponentPropsWithoutRef<"h1">) {
  const Heading = useSongOpen() ? "h2" : "h1";
  return <Heading {...props} />;
}
