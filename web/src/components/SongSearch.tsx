import { useCommon } from "@/i18n/common";
import { searchCopy } from "@/i18n/search";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { ArtistResult } from "./ArtistResult";
import { litFill } from "./cardStyles";
import { SearchField } from "./SearchField";
import { SearchHeader } from "./SearchHeader";
import { SongSearchResult } from "./SongSearchResult";
import { keys, useSongs } from "@/api/hooks";
import { browseHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { songHref, songMatchesRef, songRefFromPath } from "@/lib/listContext";
import type { CatalogSong } from "@/lib/types";
import { useSongSearchTerm } from "@/lib/useSongSearchTerm";
import { useIntentPrefetch } from "@/lib/useIntentPrefetch";
import { Link, useNavigationKey, usePathname, useRouter } from "@/lib/navigation";

const PANEL_SIZE = 6;
const quickFilters = (q: string) => ({ q, sort: "relevance" as const, limit: PANEL_SIZE });

const noteChrome = "px-4 py-3 text-sm";

export function SongSearch() {
  return <SongSearchBox />;
}

export function SongSearchBox({
  variant = "panel",
  onEscape,
  autoFocus,
}: {
  variant?: "panel" | "sheet";
  onEscape?: () => void;
  autoFocus?: boolean;
}) {
  const t = useCommon();
  const copy = t.locale === "en" ? searchCopy.en : searchCopy.el;

  const inSheet = variant === "sheet";
  const router = useRouter();
  const pathname = usePathname();
  const navigationKey = useNavigationKey();
  const wrapper = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const [draft, setDraft] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);

  const [searchedAt, setSearchedAt] = useState(navigationKey);
  if (searchedAt !== navigationKey) {
    setSearchedAt(navigationKey);
    setDraft("");
    setDismissed(false);
    setActive(-1);
  }

  const typed = draft.trim();
  const query = useSongSearchTerm(typed, keys.songs(quickFilters(typed)));
  const open = typed !== "" && !dismissed;

  const { data, isLoading, isError, refetch } = useSongs(
    quickFilters(query),
    open && query === typed,
  );

  const results = !isError && query === typed ? (data?.data ?? []) : [];
  const total = data?.meta.total ?? 0;
  const activeSong = active >= 0 ? results[active] : undefined;

  const searching = query !== typed || isLoading;
  const listShown = open && !isError && results.length > 0;

  const dismiss = useCallback(() => {
    setDismissed(true);
    setActive(-1);
  }, []);

  const here = songRefFromPath(pathname);
  const step = (song: CatalogSong) => ({
    href: songHref(song),
    replace: here !== null && songMatchesRef(song, here),
  });

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (onEscape) onEscape();
      else dismiss();
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (typed === "") return;

      event.preventDefault();
      setDismissed(false);
      setActive((current) => {
        const from = current < results.length ? current : -1;
        return event.key === "ArrowDown"
          ? Math.min(from + 1, results.length - 1)
          : Math.max(from - 1, -1);
      });
      return;
    }

    if (event.key === "Enter") {
      const song = listShown ? activeSong : undefined;
      if (song) {
        const { href, replace } = step(song);
        if (replace) router.replace(href);
        else router.push(href);
      } else if (typed !== "") {
        router.push(browseHref({ q: typed }));
      }
      return;
    }
  };

  useEffect(() => {
    if (!open || inSheet) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && wrapper.current?.contains(event.target)) return;
      dismiss();
    };

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [dismiss, inSheet, open]);

  useEffect(() => {
    if (active < 0) return;
    document.getElementById(optionId(listboxId, active))?.scrollIntoView?.({ block: "nearest" });
  }, [active, listboxId]);

  const panelBody = (): ReactNode => {
    if (listShown) {
      return (
        <>
          <div
            id={listboxId}
            role="listbox"
            aria-label={copy.searchResults}
            className={cn("p-1", !inSheet && "max-h-[50dvh] overflow-y-auto overscroll-contain")}
          >
            {results.map((song, index) => {
              const { href, replace } = step(song);
              return (
                <SongOption
                  key={song.id}
                  id={optionId(listboxId, index)}
                  href={href}
                  replace={replace}
                  song={song}
                  query={query}
                  active={index === active}
                />
              );
            })}
          </div>

          {total > results.length && (
            <Link
              href={browseHref({ q: query })}
              className="flex items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm font-medium text-fg-accent hover:bg-subtle"
            >
              {copy.seeAllSongs(t.songCount(total))}
              <span aria-hidden className="text-xl leading-none">
                →
              </span>
            </Link>
          )}
        </>
      );
    }

    if (isError && query === typed) {
      return (
        <div className="flex items-center justify-between gap-2 px-4 text-sm">
          <p role="alert" className="text-fg-danger">
            {copy.searchUnavailable}
          </p>
          <button
            type="button"
            className="min-h-11 shrink-0 font-medium text-fg-accent hover:underline"
            onClick={() => {
              wrapper.current?.querySelector("input")?.focus();
              setActive(-1);
              void refetch();
            }}
          >
            {t.tryAgain}
          </button>
        </div>
      );
    }

    return (
      <p role="status" className={cn(noteChrome, "text-fg-muted")}>
        {searching ? t.searching : `${copy.queryEmpty(query)} ${t.fewerOrCheck}`}
      </p>
    );
  };

  const box = (
    <div
      ref={wrapper}
      className="relative"
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (inSheet || !(next instanceof Node)) return;
        if (wrapper.current?.contains(next)) return;
        dismiss();
      }}
    >
      <SearchField
        value={draft}
        onChange={(next) => {
          setDraft(next);
          setDismissed(false);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={listShown}
        aria-controls={listShown ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={listShown && activeSong ? optionId(listboxId, active) : undefined}
      />

      {open && (
        <div
          className={cn(
            "overflow-hidden rounded-card border border-line-strong bg-surface",
            inSheet ? "mt-3" : "absolute inset-x-0 top-full z-dropdown mt-2 shadow-popover",
          )}
        >
          {!searching && !isError && data?.artist && <ArtistResult artist={data.artist} />}
          {panelBody()}
        </div>
      )}
    </div>
  );

  if (inSheet) return box;
  return <SearchHeader pinned={open || focused}>{box}</SearchHeader>;
}

const SongOption = memo(function SongOption({
  id,
  href,
  replace,
  song,
  query,
  active,
}: {
  id: string;
  href: string;
  replace: boolean;
  song: CatalogSong;
  query: string;
  active: boolean;
}) {
  const { prefetch } = useRouter();
  const warm = useCallback(() => {
    if (!replace) prefetch(href);
  }, [href, prefetch, replace]);
  const intent = useIntentPrefetch(warm);
  useEffect(() => {
    if (!active) return;
    intent.onFocus();
    return intent.onBlur;
  }, [active, intent.onFocus, intent.onBlur]);

  return (
    <Link
      {...intent}
      id={id}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      href={href}
      prefetch={false}
      replace={replace}
      className={cn(
        "search-result group relative block rounded-control px-3 py-3.5 transition-colors",
        litFill(active),
      )}
    >
      <SongSearchResult song={song} query={query} compact />
    </Link>
  );
});

function optionId(base: string, index: number): string {
  return `${base}-option-${index}`;
}
