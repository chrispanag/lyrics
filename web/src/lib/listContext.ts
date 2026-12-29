import { catalogQuery } from "@/lib/browse";
import type { Song } from "@/lib/types";

export const LIST_PARAM = "list";
export const NOTES_LIST_ID = "notes";

export function songHref(
  song: Pick<Song, "slug">,
  listId?: string,
  catalogSearch?: string,
): string {
  const path = `/songs/${song.slug}`;
  const params = new URLSearchParams(catalogSearch);
  if (listId) params.set(LIST_PARAM, listId);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function listHref(id: string): string {
  return `/lists/${id}`;
}

export function songRefHref(ref: string): string {
  return songHref({ slug: ref });
}

export function songRefFromPath(pathname: string): string | null {
  const ref = /^\/songs\/(?!new$)([^/]+)$/.exec(pathname)?.[1];
  if (ref === undefined) return null;
  try {
    return decodeURIComponent(ref);
  } catch {
    return ref;
  }
}

function listRefFromPath(pathname: string): string | null {
  return /^\/lists\/([^/]+)$/.exec(pathname)?.[1] ?? null;
}

export function listInView(
  pathname: string,
  searchParams: Pick<URLSearchParams, "get">,
): string | null {
  if (songRefFromPath(pathname) !== null) return searchParams.get(LIST_PARAM) || null;
  return listRefFromPath(pathname);
}

export function upHref(
  pathname: string,
  searchParams: Pick<URLSearchParams, "get">,
  { signedIn }: { signedIn: boolean },
): string {
  if (songRefFromPath(pathname) === null) {
    return listRefFromPath(pathname) && signedIn ? "/lists" : "/";
  }
  const listId = listInView(pathname, searchParams);
  if (listId) return listHref(encodeURIComponent(listId));
  const query = catalogQuery(searchParams);
  return query ? `/?${query}` : "/";
}

export function songSection(
  pathname: string,
  searchParams: Pick<URLSearchParams, "get">,
): "/" | "/lists" | undefined {
  if (songRefFromPath(pathname) === null) return undefined;
  return listInView(pathname, searchParams) ? "/lists" : "/";
}

export function songMatchesRef(song: Pick<Song, "id" | "slug">, ref: string): boolean {
  return song.slug === ref || song.id === ref;
}

export function songRefIsId(ref: string): boolean {
  return isUuid(ref);
}

export function isUuid(value: string): boolean {
  return CANONICAL_UUID.test(value) || COMPACT_UUID.test(value);
}

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMPACT_UUID = /^[0-9a-f]{32}$/i;

export function songCanonicalHref(slug: string, params: NextSearchParams): string {
  const search = searchFrom(params).toString();
  const path = songHref({ slug });
  return search ? `${path}?${search}` : path;
}

export type NextSearchParams = Record<string, string | string[] | undefined>;

export function searchFrom(params: NextSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const single of Array.isArray(value) ? value : [value]) query.append(key, single);
  }
  return query;
}

export interface ListPosition {
  listName: string;
  index: number;
  total: number;
  previous?: ListStep | undefined;
  next?: ListStep | undefined;
}

export interface ListStep {
  href: string;
  song: Pick<Song, "id" | "slug" | "title" | "language">;
}

export function listPosition(
  list: { id: string; name: string; songs?: ListStep["song"][] | undefined },
  ref: string,
): ListPosition | null {
  const songs = list.songs ?? [];
  const index = songs.findIndex((song) => songMatchesRef(song, ref));
  if (index < 0) return null;

  const step = (song: ListStep["song"] | undefined): ListStep | undefined =>
    song ? { href: songHref(song, list.id), song } : undefined;

  return {
    listName: list.name,
    index,
    total: songs.length,
    previous: step(songs[index - 1]),
    next: step(songs[index + 1]),
  };
}
