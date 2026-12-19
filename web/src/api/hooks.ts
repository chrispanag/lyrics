import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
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
  SongInput,
  SongList,
  User,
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
      queryFn: ({ signal }) =>
        apiFetch<ListResponse<CatalogSong>>(
          `/api/v1/songs${toQuery({ ...filters, view: "card" })}`,
          request ?? { signal },
        ),
    }),
  /**
   * The catalog, starting at the page in the URL, for infinite scrolling.
   * `filters` carries the page size and starting offset so each URL has its own cache entry.
   */
  songPages: (filters: SongFilters, request?: RequestOptions) =>
    infiniteQueryOptions({
      queryKey: keys.songPages(filters),
      queryFn: ({ pageParam, signal }) =>
        apiFetch<ListResponse<CatalogSong>>(
          `/api/v1/songs${toQuery({ ...filters, offset: pageParam, view: "card" })}`,
          request ?? { signal },
        ),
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
    // Keeps the previous results on screen while a new filter's first page loads.
    placeholderData: keepPreviousData,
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
function uniqueById<T extends { id: string }>(rows: T[]): T[] {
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

/** The chips themselves, which is all a brand new genre can be seen in. */
function invalidateGenreList(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: keys.genres() });
}

/**
 * Unsettles everything a genre's name is visible through, for rename and delete.
 * `["list"]` is the easy one to forget: the genre sits in `songs[].genres`.
 * Creating needs only `invalidateGenreList`. Callers return the promise so the
 * mutation settles when the caches do.
 */
function invalidateGenres(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    invalidateGenreList(queryClient),
    queryClient.invalidateQueries({ queryKey: ["songs"] }),
    queryClient.invalidateQueries({ queryKey: ["song"] }),
    queryClient.invalidateQueries({ queryKey: ["list"] }),
  ]);
}

export function useCreateGenre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiFetch<Genre>("/api/v1/genres", { method: "POST", body: { name } }),
    onSuccess: () => invalidateGenreList(queryClient),
  });
}

export function useUpdateGenre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      apiFetch<Genre>(`/api/v1/genres/${id}`, { method: "PATCH", body: { name } }),
    onSuccess: () => invalidateGenres(queryClient),
  });
}

export function useDeleteGenre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/v1/genres/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateGenres(queryClient),
  });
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

/**
 * Unsettles everything an edited song is visible through, including `["list"]`,
 * whose cached recordings feed each byline. Genre and artist pages carry
 * counts, so adding a song also invalidates them.
 */
function invalidateCatalog(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["songs"] }),
    queryClient.invalidateQueries({ queryKey: ["people"] }),
    queryClient.invalidateQueries({ queryKey: ["person"] }),
    invalidateGenreList(queryClient),
  ]);
}

function invalidateSongs(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    invalidateCatalog(queryClient),
    queryClient.invalidateQueries({ queryKey: ["list"] }),
  ]);
}

export function useCreateSong() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SongInput) =>
      apiFetch<Song>("/api/v1/songs", { method: "POST", body: input }),
    onSuccess: () => invalidateCatalog(queryClient),
  });
}

export function useUpdateSong(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SongInput & { expected_updated_at: string }) =>
      apiFetch<Song>(`/api/v1/songs/${id}`, { method: "PATCH", body: input }),
    onSuccess: (song) => {
      // Also refresh the other address when it was previously visited.
      queryClient.setQueryData(keys.song(id), song);
      queryClient.setQueriesData({ queryKey: keys.song(song.id) }, song);
      queryClient.setQueriesData({ queryKey: keys.song(song.slug) }, song);
      return invalidateSongs(queryClient);
    },
  });
}

export function useDeleteSong() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/v1/songs/${id}`, { method: "DELETE" }),
    onSuccess: () =>
      Promise.all([
        invalidateSongs(queryClient),
        queryClient.invalidateQueries({ queryKey: keys.lists() }),
      ]),
  });
}

export function useCreateList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; description?: string; is_public?: boolean }) =>
      apiFetch<SongList>("/api/v1/lists", { method: "POST", body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.lists() }),
  });
}

/**
 * Copies a list the caller can read into one they own. Omitting the name keeps
 * the original's. The body is `{}`, never absent: the API rejects an empty body.
 */
export function useCopyList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name?: string | undefined }) =>
      apiFetch<SongList>(`/api/v1/lists/${id}/copy`, {
        method: "POST",
        body: name === undefined ? {} : { name },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.lists() }),
  });
}

export function useUpdateList(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name?: string; description?: string | null; is_public?: boolean }) =>
      apiFetch<SongList>(`/api/v1/lists/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.lists() });
      void queryClient.invalidateQueries({ queryKey: keys.list(id) });
    },
  });
}

/** Large lists send only the move. Keep the permutation locally for optimistic rendering. */
export type ListOrder = string[] | { ids: string[]; movedId: string };

export function listOrder(ids: string[], movedId: string): ListOrder {
  return ids.length > 2000 ? { ids, movedId } : ids;
}

function reorderBody(order: ListOrder) {
  if (Array.isArray(order)) return { song_ids: order };
  const index = order.ids.indexOf(order.movedId);
  return { song_id: order.movedId, before_id: order.ids[index + 1] ?? null };
}

/**
 * Saves a new order for a list's songs, optimistically; a failure rolls back
 * and refetches. The response is not written to the cache: an older reply
 * landing last would reinstate a superseded order.
 */
export function useReorderList(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["reorder", id],
    // Serializes one list's saves so two drags cannot race at the server.
    // onMutate still runs immediately.
    scope: { id: `reorder-${id}` },
    mutationFn: (order: ListOrder) =>
      apiFetch<SongList>(`/api/v1/lists/${id}/reorder`, {
        method: "POST",
        body: reorderBody(order),
      }),
    onMutate: async (order) => {
      const songIds = Array.isArray(order) ? order : order.ids;
      // An in-flight read would otherwise land after this write and undo it.
      await queryClient.cancelQueries({ queryKey: keys.list(id) });

      const previous = queryClient.getQueryData<SongList>(keys.list(id));
      if (previous?.songs) {
        const bySongId = new Map(previous.songs.map((song) => [song.id, song]));
        const reordered = songIds.flatMap((songId) => bySongId.get(songId) ?? []);
        // Only for an exact permutation of the cache; otherwise a song would
        // vanish on screen while the server keeps it.
        if (reordered.length === songIds.length && reordered.length === previous.songs.length) {
          queryClient.setQueryData<SongList>(keys.list(id), { ...previous, songs: reordered });
        }
      }
      return { previous };
    },
    onSettled: (_data, error, _order, context) => {
      // onSettled includes this save in the count. Only the last queued save
      // may undo an optimistic move or read the authoritative order.
      if (queryClient.isMutating({ mutationKey: ["reorder", id] }) !== 1) return;
      if (error && context?.previous) queryClient.setQueryData(keys.list(id), context.previous);
      return queryClient.invalidateQueries({ queryKey: keys.list(id) });
    },
  });
}

export function useDeleteList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/v1/lists/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.lists() }),
  });
}

/**
 * Unsettles everything a song's membership of a list is visible through. Shared
 * by every mutation that changes membership, so none goes stale. Returned from
 * `onSuccess`, it keeps the mutation pending until the refetch lands: a row
 * read off the old membership cannot be pressed in between.
 */
function invalidateMembership(
  queryClient: QueryClient,
  listId: string,
  songId: string,
): Promise<unknown> {
  return Promise.all([
    // A row sends the UUID. The open song and its sheet may use a slug,
    // especially while the full song is loading.
    queryClient.invalidateQueries({ queryKey: ["song-lists"] }),
    queryClient.invalidateQueries({
      queryKey: ["song"],
      predicate: ({ queryKey }) => {
        const song = queryClient.getQueryData<Song>(queryKey);
        return queryKey[1] === songId || (!!song && songMatchesRef(song, songId));
      },
    }),
    queryClient.invalidateQueries({ queryKey: keys.lists() }),
    queryClient.invalidateQueries({ queryKey: keys.list(listId) }),
  ]);
}

/** Adds or removes a song from a list, from the song's page. */
export function useToggleSongInList(songId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, present }: { listId: string; present: boolean }) =>
      apiFetch<void>(`/api/v1/lists/${listId}/songs/${songId}`, {
        method: present ? "DELETE" : "PUT",
      }),
    onSuccess: (_data, { listId }) => invalidateMembership(queryClient, listId, songId),
  });
}

/**
 * Takes a song out of one list, from that list's own page. Keyed by list, so
 * one mutation serves every row and `variables` names the row in flight.
 */
export function useRemoveSongFromList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (songId: string) =>
      apiFetch<void>(`/api/v1/lists/${listId}/songs/${songId}`, { method: "DELETE" }),
    onSuccess: (_data, songId) => invalidateMembership(queryClient, listId, songId),
  });
}

export function useUsers(query: string, role: string) {
  return useInfiniteQuery({
    queryKey: keys.users(query, role),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      apiFetch<ListResponse<User>>(
        `/api/v1/admin/users${toQuery({ q: query, role, limit: 50, offset: pageParam })}`,
        { signal },
      ),
    getNextPageParam: (last) => {
      const next = last.meta.offset + last.data.length;
      return last.data.length > 0 && next < last.meta.total ? next : undefined;
    },
    select: (data) => ({
      users: uniqueById(data.pages.flatMap((page) => page.data)),
      total: data.pages.at(-1)?.meta.total ?? 0,
    }),
  });
}

export function useSetUserRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      apiFetch<User>(`/api/v1/admin/users/${id}/role`, { method: "PATCH", body: { role } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useUpdateProfile() {
  return useMutation({
    mutationFn: (input: { display_name: string | null }) =>
      apiFetch<User>("/api/v1/me", { method: "PATCH", body: input }),
  });
}

/**
 * Stores a profile picture, replacing any previous one. Answers with the
 * updated user. Unsettles `["users"]`, whose cached `avatar_updated_at` is
 * what `Avatar` decides from.
 */
export function useUploadAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (image: Blob) =>
      apiFetch<User>("/api/v1/me/avatar", { method: "POST", body: image }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useRemoveAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<User>("/api/v1/me/avatar", { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
}
