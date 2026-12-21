import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type UseQueryOptions,
} from "@tanstack/react-query";

import { useMemo } from "react";

import { type RequestOptions, apiFetch, toQuery } from "./client";
import { songMatchesRef } from "@/lib/listContext";
import type {
  CatalogSong,
  Genre,
  ListResponse,
  Person,
  Song,
  SongFilters,
  SongList,
} from "@/lib/types";

/** Query key factory, so invalidations cannot drift from the keys they target. */
export const keys = {
  songs: (filters: SongFilters) => ["songs", filters] as const,
  // Under `songs`, so every invalidation of the catalog reaches it too.
  songPages: (filters: SongFilters) => ["songs", "pages", filters] as const,
  song: (id: string) => ["song", id] as const,
  people: (query: string) => ["people", query] as const,
  person: (id: string) => ["person", id] as const,
  genres: () => ["genres"] as const,
  genreDescription: (id: string) => ["genre-description", id] as const,
  lists: () => ["lists"] as const,
  list: (id: string) => ["list", id] as const,
  songLists: (songId: string) => ["song-lists", songId] as const,
  users: (query: string, role: string) => ["users", query, role] as const,
};

// A punctuation-only query has no searchable terms. Keep the empty
// result distinct from clearing the field, which loads the catalog.
function songCards(
  filters: SongFilters,
  options: RequestOptions,
): Promise<ListResponse<CatalogSong>> {
  if (filters.q && !/[\p{L}\p{Nd}]/u.test(filters.q)) {
    return Promise.resolve({
      data: [],
      meta: { total: 0, limit: filters.limit ?? 20, offset: filters.offset ?? 0 },
    });
  }
  return apiFetch(`/api/v1/songs${toQuery({ ...filters, view: "card" })}`, options);
}

/**
 * The catalog's reads as whole query definitions — key, request and result
 * type together — which the hooks below use and a server page prefetches with
 * the same object, so the entry it hands over cannot hold an answer to a
 * different question under the right key. `request` is for the server, which
 * reads as a guest (`anonymous`).
 */
export const queries = {
  songs: (filters: SongFilters, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.songs(filters),
      queryFn: ({ signal }) => songCards(filters, request ?? { signal }),
    }),
  /**
   * The catalog, starting at the page in the URL, for infinite scrolling.
   * `filters` carries the page size and starting offset so each URL has its own cache entry.
   */
  songPages: (filters: SongFilters, request?: RequestOptions) =>
    infiniteQueryOptions({
      queryKey: keys.songPages(filters),
      queryFn: ({ pageParam, signal }) =>
        songCards({ ...filters, offset: pageParam }, request ?? { signal }),
      initialPageParam: filters.offset ?? 0,
      // An empty page ends the list even short of `total`, so a catalog that
      // shrank under the reader cannot ask for the same offset forever.
      getNextPageParam: (last) => {
        const next = last.meta.offset + last.data.length;
        return last.data.length > 0 && next < last.meta.total ? next : undefined;
      },
      // A refetch asks for every page loaded, one after another, so coming
      // back from a song should not; an edit invalidates it instead.
      staleTime: 5 * 60_000,
    }),
  person: (id: string, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.person(id),
      // Encoded: the id comes straight from the address bar.
      queryFn: () => apiFetch<Person>(`/api/v1/people/${encodeURIComponent(id)}`, request),
      staleTime: 5 * 60_000,
    }),
  genres: (request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.genres(),
      queryFn: () => apiFetch<ListResponse<Genre>>("/api/v1/genres", request),
      staleTime: 5 * 60_000,
    }),
  genreDescription: (id: string, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.genreDescription(id),
      queryFn: async ({ signal }) => {
        const { description } = await apiFetch<{ description: string }>(
          `/api/v1/genres/${encodeURIComponent(id)}/description`,
          request ?? { signal },
        );
        return description;
      },
    }),
  /**
   * A song by either of its addresses. No `staleTime`: the client's default
   * lets a prefetch on intent skip a song that is still fresh.
   */
  song: (ref: string, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.song(ref),
      // Encoded: the ref comes straight from the address bar.
      queryFn: () => apiFetch<Song>(`/api/v1/songs/${encodeURIComponent(ref)}`, request),
    }),
  /** The signed-in reader's lists. */
  lists: () =>
    queryOptions({
      queryKey: keys.lists(),
      queryFn: () => apiFetch<ListResponse<SongList>>("/api/v1/lists"),
    }),
};

/**
 * A page of songs. `enabled` lets the quick search ask for nothing while empty
 * (an absent `q` means the whole catalog); it is a boolean, not an options bag,
 * so no caller can override `queryKey` or `placeholderData`.
 */
export function useSongs(filters: SongFilters, enabled = true) {
  return useQuery({
    ...queries.songs(filters),
    // Quick search opens the first result on Enter. Never carry a stale match.
    enabled,
  });
}

/**
 * The catalog as an infinite list (`queries.songPages`), read as the songs
 * loaded so far and the latest page's count, which sees songs added or removed
 * since the first.
 */
export function useSongPages(filters: SongFilters) {
  return useInfiniteQuery({
    ...queries.songPages(filters),
    // Old rows would link to songs with the new search parameters.
    select: loadedSongs,
  });
}

/**
 * `useSongPages`'s view of its pages. Hoisted, so `select` keeps its identity
 * and React Query reruns it only when the pages change, not on every render.
 */
function loadedSongs(data: InfiniteData<ListResponse<CatalogSong>, number>) {
  return {
    pageCount: data.pages.length,
    songs: uniqueById(data.pages.flatMap((page) => page.data)),
    total: data.pages.at(-1)?.meta.total ?? 0,
  };
}

/**
 * Rows in their order, each kept at its first appearance. Offsets shift
 * when a row is added mid-scroll, which repeats one across two pages, and a
 * key seen twice is a React error.
 */
export function uniqueById<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

/**
 * The song at this address as a catalog page or a list already holds it, minus
 * its lyrics (`Song.lyrics`: list reads leave them out). Matched by slug or id,
 * since the address may be either. Undefined when no cached page has it.
 */
function cachedSummary(queryClient: QueryClient, ref: string): CatalogSong | undefined {
  const matches = (song: CatalogSong) => songMatchesRef(song, ref);
  const pages = queryClient.getQueriesData<
    ListResponse<CatalogSong> | InfiniteData<ListResponse<CatalogSong>, number>
  >({ queryKey: ["songs"] });
  for (const [, data] of pages) {
    // Page by page rather than flattened: the first match ends it.
    for (const page of data && "pages" in data ? data.pages : data ? [data] : []) {
      const found = page.data.find(matches);
      if (found) return found;
    }
  }
  for (const [, list] of queryClient.getQueriesData<SongList>({ queryKey: ["list"] })) {
    const found = list?.songs?.find(matches);
    if (found) return found;
  }
  return undefined;
}

/**
 * A full list summary can act as placeholder data. A compact catalog row
 * only supplies a separate heading preview. The editor opts out of both
 * so it cannot initialize its form before the lyrics arrive.
 */
export function useSong(id: string | undefined, { fromCachedCard = false } = {}) {
  const queryClient = useQueryClient();
  // Looked up once per address: a function placeholder is only reused while it
  // matched, so a miss would scan the cache again on every render.
  const placeholder = useMemo(
    () => (fromCachedCard && id ? cachedSummary(queryClient, id) : undefined),
    [queryClient, id, fromCachedCard],
  );
  // Compact cards can supply a heading, but must never become editable songs.
  const preview = placeholder && "byline" in placeholder ? placeholder : undefined;
  const { data, error, isPlaceholderData, isLoading } = useQuery({
    ...queries.song(id ?? ""),
    enabled: Boolean(id),
    // Not `keepPreviousData`: the last song must never stand in for the next.
    ...(placeholder && "recordings" in placeholder && { placeholderData: placeholder }),
  });
  return { data, error, isPlaceholderData, isLoading, preview: isLoading ? preview : undefined };
}

export function usePeople(query: string, options?: Partial<UseQueryOptions<ListResponse<Person>>>) {
  return useQuery({
    queryKey: keys.people(query),
    queryFn: ({ signal }) =>
      apiFetch<ListResponse<Person>>(`/api/v1/people${toQuery({ q: query, limit: 20 })}`, {
        signal,
      }),
    staleTime: 60_000,
    ...options,
  });
}

/** A single person, used to label an active artist filter with their name. */
export function usePerson(id: string | undefined) {
  return useQuery({ ...queries.person(id ?? ""), enabled: Boolean(id) });
}

export function useGenres() {
  return useQuery(queries.genres());
}

export function useGenreDescription(id: string | undefined) {
  return useQuery({ ...queries.genreDescription(id ?? ""), enabled: Boolean(id) });
}

export function useLists(enabled: boolean) {
  return useQuery({ ...queries.lists(), enabled });
}

/**
 * A single list, once the caller's identity is settled. `ready` is required: a
 * guest request gets 404 on a private list, which no retry recovers from.
 */
export function useList(id: string | undefined, ready: boolean) {
  return useQuery({
    queryKey: keys.list(id ?? ""),
    queryFn: () => apiFetch<SongList>(`/api/v1/lists/${id}`),
    enabled: Boolean(id) && ready,
  });
}

/** Which of the current user's lists contain a song. */
export function useSongLists(songId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: keys.songLists(songId ?? ""),
    queryFn: () => apiFetch<{ list_ids: string[] }>(`/api/v1/songs/${songId}/lists`),
    enabled: Boolean(songId) && enabled,
  });
}
