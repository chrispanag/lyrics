"use client";

import type { CommonMessages } from "@/i18n/common.en";
import { useCommon } from "@/i18n/common";
import { lazy, Suspense, useContext, useEffect, useState } from "react";
import { Plus, SixteenthNotes } from "lucide-react";

import { ApiError } from "@/api/client";
import { keys, useGenreDescription, useGenres, usePerson, useSongPages } from "@/api/hooks";
import { UserContext } from "@/auth/context";
import { ArtistResult } from "@/components/ArtistResult";
import { CatalogEditor } from "@/components/CatalogEditor";
import { ButtonLink } from "@/components/ButtonLink";
import { InfiniteScrollTrigger } from "@/components/InfiniteScrollTrigger";
import { PaneHeading, ReaderPane } from "@/components/ReaderSplit";
import { CATALOG_SEARCH_ATTRIBUTE, SearchField } from "@/components/SearchField";
import { SearchHeader } from "@/components/SearchHeader";
import { SongCard } from "@/components/SongCard";
import { songStack, songStackBleed } from "@/components/cardStyles";
import { linkClasses, pageTitle } from "@/components/textStyles";
import { HomeCopy } from "@/components/HomeIntro";

import { cn } from "@/lib/cn";
import { Button, Chip, EmptyState, ErrorMessage, Sheet, Skeletons, Tally } from "@/components/ui";
import { useSongSearchTerm } from "@/lib/useSongSearchTerm";
import { LANGUAGE_LABELS, hasRole } from "@/lib/types";
import {
  browseHref,
  catalogName,
  catalogTitle,
  catalogPageHref,
  catalogQuery,
  catalogView,
  FILTER_KEYS,
  isCatalogHome,
  viewGenre,
} from "@/lib/browse";
import { useSongOpen } from "@/lib/catalogPane";

import { useNavigationKey, useSearchParams, useSetSearchParams } from "@/lib/navigation";

const CatalogFilters = lazy(() => import("@/components/CatalogFilters"));

function applyQuery(params: URLSearchParams, query: string) {
  params.delete("page");
  if (query) params.set("q", query);
  else params.delete("q");
}

function CatalogSearch({
  query,
  onEditing,
}: {
  query: string;
  onEditing: (editing: boolean) => void;
}) {
  const params = useSearchParams();
  const setParams = useSetSearchParams();
  const address = useNavigationKey();
  const [input, setInput] = useState(query);
  const draft = input.trim();

  const [sync, setSync] = useState({ address, submitted: query });
  if (address !== sync.address) {
    setSync({ address, submitted: query });
    if (query !== sync.submitted) setInput(query);
  }

  const editing = draft !== query;
  useEffect(() => onEditing(editing), [editing, onEditing]);

  const pending = new URLSearchParams(params.toString());
  applyQuery(pending, draft);
  const debounced = useSongSearchTerm(draft, keys.songPages(catalogView(pending).filters));

  useEffect(() => {
    if (sync.submitted !== query || debounced !== draft || draft === query) return;
    setParams((next) => applyQuery(next, draft), { replace: true });
    setSync({ address, submitted: draft });
  }, [debounced, draft, query, address, sync.submitted, setParams]);

  return <SearchField value={input} onChange={setInput} {...{ [CATALOG_SEARCH_ATTRIBUTE]: "" }} />;
}

function FilterIcon() {
  return (
    <svg
      aria-hidden
      className="size-5 [&_path]:transition-[translate,stroke-dashoffset] [&_path]:duration-180 [&_path]:ease-out"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <g strokeDasharray="18 4">
        <path d="M3 5H21" strokeDashoffset="11" className="filter-shift:[stroke-dashoffset:15]" />
        <path
          d="M21 12H3 M3 19H21"
          strokeDashoffset="9"
          className="filter-shift:[stroke-dashoffset:13]"
        />
      </g>
      <path d="M14 3v4 M16 17v4" className="translate-0 filter-shift:-translate-x-[4px]" />
      <path d="M8 10v4" className="translate-0 filter-shift:translate-x-[4px]" />
    </svg>
  );
}

function emptyHint(t: CommonMessages, searched: boolean, filtered: boolean): string {
  if (searched && filtered) return t.fewerOrRemove;
  if (searched) return t.fewerOrCheck;
  if (filtered) return t.noFilterMatch;
  return t.emptyCatalog;
}

export function BrowsePage() {
  const t = useCommon();

  const params = useSearchParams();
  const setParams = useSetSearchParams();
  const user = useContext(UserContext);
  const [editing, setEditing] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const view = catalogView(params);
  const songOpen = useSongOpen();
  const home = !songOpen && isCatalogHome(view);
  const { query, genreSlug, language, personId, activeSort, filters } = view;
  const {
    data,
    isPending,
    isError,
    error,
    hasNextPage,
    fetchNextPage,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSongPages(filters);
  const { data: genres } = useGenres();

  const clearFilters = ({ sort = false } = {}) =>
    setParams((next) => {
      next.delete("page");
      for (const key of FILTER_KEYS) next.delete(key);
      if (sort) next.delete("sort");
    });

  const setParam = (key: string, value: string | null) => {
    setParams((next) => {
      next.delete("page");
      if (value) next.set(key, value);
      else next.delete(key);
    });
  };

  const activeGenre = viewGenre(view, genres?.data);
  const { data: genreDescription } = useGenreDescription(
    view.subject === "genre" ? activeGenre?.id : undefined,
  );
  const { data: activePerson } = usePerson(personId);
  const filterCount = FILTER_KEYS.filter((key) => filters[key]).length;
  const hasFilters = filterCount > 0;
  const sortLabel =
    query &&
    activeSort !== "relevance" &&
    { title: t.alphabetic, popularity: t.popular, newest: t.newest, oldest: t.oldest }[activeSort];
  const total = data?.total ?? 0;
  const songs = data?.songs ?? [];

  const records = { person: activePerson, genre: activeGenre };
  const named = catalogName(view, records, t);
  const label = catalogTitle(view, records, t) ?? t.browse;
  const name = view.page === 1 ? label : t.pageTitle(label, view.page);
  const landing = view.subject === "person" || view.subject === "genre" ? named : undefined;
  const searching = editing || isPending;
  const empty = !searching && data !== undefined && songs.length === 0;
  const cardSearch = catalogQuery(params);
  const pageBase =
    activeSort === "newest" && !language && !query && view.subject !== "mixed"
      ? browseHref({ person: personId, genre_slug: genreSlug })
      : undefined;

  return (
    <ReaderPane
      title={name}
      masthead={hasFilters || home ? undefined : <HomeCopy />}
      header={
        <SearchHeader
          trailing={
            <Button
              size="icon"
              variant={hasFilters ? "primary" : "secondary"}
              onClick={() => setFiltersOpen(true)}
              aria-label={hasFilters ? t.activeFilters(filterCount) : t.filters}
              className="filter-button relative"
              data-open={filtersOpen || undefined}
            >
              <FilterIcon />
              {hasFilters && (
                <span
                  aria-hidden
                  className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-surface text-[10px] font-semibold text-fg-accent-subtle"
                >
                  {filterCount}
                </span>
              )}
            </Button>
          }
          below={
            (hasFilters || sortLabel) && (
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {sortLabel && <Chip onRemove={() => setParam("sort", null)}>{sortLabel}</Chip>}
                {personId && (
                  <Chip onRemove={() => setParam("person", null)}>
                    {activePerson?.name ?? t.artist}
                  </Chip>
                )}
                {genreSlug && (
                  <Chip onRemove={() => setParam("genre_slug", null)}>
                    {activeGenre?.name ?? genreSlug}
                  </Chip>
                )}
                {language && (
                  <Chip onRemove={() => setParam("language", null)}>
                    {Object.hasOwn(LANGUAGE_LABELS, language)
                      ? t[LANGUAGE_LABELS[language as keyof typeof LANGUAGE_LABELS]]
                      : language}
                  </Chip>
                )}
              </div>
            )
          }
        >
          <CatalogSearch query={query} onEditing={setEditing} />
        </SearchHeader>
      }
    >
      {!home && (
        <PaneHeading className={landing ? `${pageTitle} mb-1` : "sr-only"}>
          {landing ?? name}
        </PaneHeading>
      )}
      {landing && view.subject === "genre" && activeGenre && (
        <>
          {genreDescription && (
            <p className="my-3 whitespace-pre-wrap break-words leading-relaxed">
              {genreDescription}
            </p>
          )}
          <CatalogEditor key={activeGenre.id} genre={activeGenre} />
        </>
      )}
      {!searching && (!isError || isFetchNextPageError) && data?.artist && (
        <div className="mb-3">
          <ArtistResult artist={data.artist} />
        </div>
      )}
      <div className="mb-4 flex items-center justify-between gap-3">
        <Tally className={empty ? "sr-only" : ""}>
          {searching ? t.searching : t.songCount(total)}
        </Tally>
        {hasRole(user?.role, "contributor") && (
          <ButtonLink href="/songs/new" prefetch={false} variant="secondary" size="sm">
            <Plus aria-hidden className="turn-icon size-4" />
            {t.addSong}
          </ButtonLink>
        )}
      </div>

      {!editing && isError && !isFetchNextPageError && (
        <ErrorMessage>
          {t.locale === "en" && error instanceof ApiError ? error.message : t.loadSongsFailed}
        </ErrorMessage>
      )}

      {isPending && (
        <Skeletons
          count={8}
          className={query ? "h-20 w-full" : "h-14 w-full"}
          stackClassName={cn(songStackBleed, songStack)}
        />
      )}

      {empty && (
        <EmptyState
          icon={<SixteenthNotes className="size-12" />}
          title={query || hasFilters ? t.noMatches : t.noSongs}
          description={emptyHint(t, Boolean(query), hasFilters)}
          action={
            hasFilters && (
              <Button variant="secondary" size="sm" onClick={() => clearFilters()}>
                {t.clearFilters}
              </Button>
            )
          }
        />
      )}

      {!editing && pageBase && view.page > 1 && (
        <a
          href={catalogPageHref(pageBase, view.page - 1)}
          rel="prev"
          className={linkClasses("quiet", "inline-block py-3 text-sm")}
        >
          {t.previousPage}
        </a>
      )}

      <div
        inert={editing}
        aria-busy={searching}
        data-public-ready={data ? "" : undefined}
        className={cn("catalog-rows", songStackBleed, !query && songStack, editing && "opacity-60")}
      >
        {songs.map((song) => (
          <SongCard key={song.id} song={song} search={cardSearch} query={query} />
        ))}
      </div>

      {!editing && isFetchingNextPage && (
        <Skeletons
          count={2}
          className={query ? "h-20 w-full" : "h-14 w-full"}
          stackClassName={cn("mt-1", songStackBleed, songStack)}
        />
      )}

      {!editing && isFetchNextPageError && (
        <div className="mt-4 space-y-3">
          <ErrorMessage>
            {t.locale === "en" && error instanceof ApiError ? error.message : t.loadMoreFailed}
          </ErrorMessage>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fetchNextPage({ cancelRefetch: false })}
          >
            {t.tryAgain}
          </Button>
        </div>
      )}

      {!editing && hasNextPage && !isFetching && !isFetchNextPageError && (
        <InfiniteScrollTrigger onLoadMore={() => fetchNextPage()} />
      )}

      {!editing && pageBase && data && hasNextPage && (
        <a
          href={catalogPageHref(pageBase, view.page + data.pageCount)}
          rel="next"
          className={linkClasses("quiet", "inline-block py-3 text-sm")}
        >
          {t.nextPage}
        </a>
      )}

      {filtersOpen && (
        <Sheet open onClose={() => setFiltersOpen(false)} title={t.filters}>
          <Suspense fallback={t.loading}>
            <CatalogFilters
              view={view}
              genres={genres?.data}
              setParam={setParam}
              clear={() => clearFilters({ sort: true })}
              close={() => setFiltersOpen(false)}
            />
          </Suspense>
        </Sheet>
      )}
    </ReaderPane>
  );
}
