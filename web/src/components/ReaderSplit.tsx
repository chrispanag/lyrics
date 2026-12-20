"use client";

import { useCommon } from "@/i18n/common";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ComponentPropsWithoutRef,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { keys } from "@/api/hooks";
import { sheetChrome, sheetFrame } from "@/components/cardStyles";
import { contentWidth } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { catalogView, isCatalogHome } from "@/lib/browse";
import { PreviousSongSlug, SongOpenContext, useSongOpen } from "@/lib/catalogPane";
import { cn } from "@/lib/cn";
import { songRefFromPath } from "@/lib/listContext";
import { usePathname, useSearchParams } from "@/lib/navigation";
import type { Song } from "@/lib/types";

/**
 * The catalog, or a list, on the left and the lyrics on the right, once the
 * content column can hold both — an inbox beside the message it has open.
 *
 * The column is what is left after the navigation rail (4rem). `@3xl` is
 * 48rem, so a window of 52rem and up. Below that, the address picks one screen
 * and it fills the page. Which one is showing follows the address, in CSS, so
 * the server and the browser agree before either knows the width.
 *
 * `@5xl` (64rem) is the column a 68rem window leaves, where the list widens.
 *
 * Side by side, the two panes are sheets on the page's color, set apart by
 * the gap between them rather than a rule (`SHEET`). The rail on their left
 * draws no edge of its own, so the frame has no padding there.
 *
 * Neither pane scrolls as a whole. The search and the song's tools stay put,
 * and each scrollbar belongs to the list or the lyrics under that bar. The
 * list keeps its place because its scroller lives in the catalog slot, which
 * stays mounted. A song starts at the top of its own lyrics.
 *
 * The frame is one viewport tall. A fractional device pixel makes that a pixel
 * taller than the window, which paints a scrollbar down the screen, through
 * both headers. While the panes are up the window does not scroll
 * (`html.reader-panes` in index.css).
 */
/**
 * A pane, side by side: a `sheetChrome` column that scrolls inside itself.
 */
const SHEET = cn(
  "@3xl/app:flex @3xl/app:min-h-0 @3xl/app:flex-col @3xl/app:overflow-hidden",
  sheetChrome,
);

/** The two panes' frame. `reader-frame`: the specs find the frame by it. */
const FRAME = cn(
  "reader-frame @3xl/app:flex @3xl/app:h-dvh @3xl/app:gap-(--sheet-inset) @3xl/app:overflow-hidden",
  sheetFrame,
);

export function ReaderSplit({ catalog, children }: { catalog: ReactNode; children: ReactNode }) {
  const t = useCommon();

  const pathname = usePathname();
  const songRef = songRefFromPath(pathname);
  const onSong = songRef !== null;

  // The reader stays mounted across song pages. A song opened by ID still
  // needs its slug for comparison with the next page's related links.
  const client = useQueryClient();
  const [currentRef, setCurrentRef] = useState(songRef);
  const [previousSlug, setPreviousSlug] = useState<string | null>(null);
  if (currentRef !== songRef) {
    const previous = currentRef && client.getQueryData<Song>(keys.song(currentRef));
    setPreviousSlug(previous ? previous.slug : currentRef);
    setCurrentRef(songRef);
  }

  const frame = useRef<HTMLDivElement>(null);
  // A direct song link starts without a catalog on both server and client.
  // Mount it only if the column is wide enough or the reader opens it.
  // Latched: once the list has shown it keeps reading while hidden, so coming
  // back from a song does not refetch every page it had loaded.
  const [seen, setSeen] = useState(!onSong);
  if (!onSong && !seen) setSeen(true);

  useLayoutEffect(() => {
    const frameEl = frame.current;
    const root = document.documentElement;
    if (!frameEl) return;
    // The first reader commit is independent of session restoration.
    if (!performance.getEntriesByName("songfolio-reader-mounted").length)
      performance.mark("songfolio-reader-mounted");
    // The content column. Its width is what the `@3xl/app` queries answer.
    const column = frameEl.closest("main") ?? frameEl.parentElement;
    const apply = () => {
      const panes = getComputedStyle(frameEl).overflowY === "hidden";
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

  // Keep the catalog mounted in the same slot when opening a song. Only the
  // homepage introduction comes before the list in reading order.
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
      <PreviousSongSlug value={previousSlug}>{children}</PreviousSongSlug>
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

/**
 * The frame of the pane `ReaderSplit` puts on the left, the catalog's or a
 * list's: its `header` above, and under it the pane's content. Beside the
 * lyrics it is a fixed column, so the header stays put and only the content
 * scrolls, its scrollbar starting under the header. Below that it is the page,
 * and the header sticks as the page scrolls.
 *
 * While no song is open the pane is the page, so it names the tab after
 * `title`, nameless while that is still loading. Beside a song the song does.
 */
export function ReaderPane({
  header,
  masthead,
  title,
  children,
}: {
  header: ReactNode;
  /**
   * Above the header, until the panes split: it scrolls away, and the header
   * sticks where it was. Not drawn as a pane beside a song.
   */
  masthead?: ReactNode;
  title?: string | undefined;
  children: ReactNode;
}) {
  const songOpen = useSongOpen();
  return (
    <div className="@3xl/app:flex @3xl/app:min-h-0 @3xl/app:flex-1 @3xl/app:flex-col">
      {!songOpen && <PageTitle name={title} />}
      {masthead && <Masthead>{masthead}</Masthead>}
      {/* `contents` below `@3xl`: a box only as tall as the header would be
          the sticky header's whole scroll range, and it would scroll away.
          Right after the masthead, as index.css's rule for it expects. */}
      <div className="contents @3xl/app:block @3xl/app:shrink-0">{header}</div>
      <div className="@3xl/app:min-h-0 @3xl/app:flex-1 @3xl/app:overflow-y-auto @3xl/app:overscroll-y-contain">
        <div className={cn("mx-auto px-4 py-4", contentWidth)}>{children}</div>
      </div>
    </div>
  );
}

/**
 * A pane's masthead, until the panes split: in the pane's own column, clear of
 * a notched phone's status bar, since nothing is above it.
 *
 * The header under it keeps the status bar's room too, for when it sticks.
 * Pulled up by that room, the room lies over the masthead's foot, and while
 * the header has not stuck it is drawn clear (index.css), not as a band
 * between the two. Whether it has is read from a 1px line where the header's
 * top rests: on screen, the header is below the top. While it is, the
 * masthead carries `data-masthead-showing`.
 */
export function Masthead({ children, home = false }: { children: ReactNode; home?: boolean }) {
  const masthead = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = masthead.current;
    const line = mark.current;
    if (!box || !line) return;
    const observer = new IntersectionObserver((entries) => {
      // The newest: a busy main thread can hand over several for the line.
      const entry = entries[entries.length - 1];
      box.toggleAttribute("data-masthead-showing", Boolean(entry?.isIntersecting));
    });
    observer.observe(line);
    return () => observer.disconnect();
  }, []);

  return (
    // Drawn showing: a page opens at its top, where the masthead is, so the
    // header's room is clear from the first paint rather than once the
    // observer first answers. React never sets the attribute again; the
    // observer owns it from there.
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

/**
 * The pane's heading: the page's h1 on its own, and an h2 beside a song, which
 * holds the page's h1 itself. The pane's cards are h2s either way.
 */
export function PaneHeading(props: ComponentPropsWithoutRef<"h1">) {
  const Heading = useSongOpen() ? "h2" : "h1";
  return <Heading {...props} />;
}
