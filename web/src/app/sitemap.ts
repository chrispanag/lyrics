import type { MetadataRoute } from "next";

import { apiFetch, guestRead, toQuery } from "@/api/client";
import { genrePageHref, personPageHref } from "@/lib/browse";
import { isUuid, listHref, songHref } from "@/lib/listContext";
import { SITE_ORIGIN } from "@/lib/site";
import type { CreditedPerson, Genre, ListResponse, PublicList, Song } from "@/lib/types";

// Absolute URLs throughout: `metadataBase` is not read here.

// Without this the sitemap is evaluated at build time, with no API, and ships
// empty until the next deploy.
export const dynamic = "force-dynamic";

// The API clamps `limit` to 100 (httpx.Pagination).
const PAGE = 100;

type SongAddress = Pick<Song, "slug" | "updated_at">;
type Entry = MetadataRoute.Sitemap[number];

/**
 * The catalog's address, every genre's and every person's catalog page, every
 * song's and every public list's, or the static routes alone.
 *
 * All or nothing, across every read: a sitemap missing half the songs, or
 * every list, looks exactly like a smaller catalog. The cause is logged, since
 * nothing else reports it.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const home = { url: `${SITE_ORIGIN}/` };
  try {
    const [genres, people, songs, lists] = await Promise.all([
      genreEntries(),
      walk<CreditedPerson>("/api/v1/credited-people", personEntry),
      walk<SongAddress>("/api/v1/song-addresses", songEntry),
      walk<PublicList>("/api/v1/public-lists", listEntry),
    ]);
    return [home, ...genres, ...people, ...songs, ...lists];
  } catch (caught) {
    console.error("sitemap: could not enumerate the catalog", caught);
    return [home];
  }
}

/**
 * Each collection is ordered oldest first. Walk two pages at a time per
 * collection so one crawl leaves capacity in the API's ten-connection pool.
 * Keep the first count fixed and preserve page order even on a slow read.
 */
async function walk<T>(path: string, entry: (row: T) => Entry): Promise<Entry[]> {
  const page = (offset: number) =>
    apiFetch<ListResponse<T>>(`${path}${toQuery({ limit: PAGE, offset })}`, guestRead());

  const first = await page(0);
  const entries = first.data.map(entry);
  const total = first.meta.total;
  for (let offset = PAGE; offset < total; offset += 2 * PAGE) {
    const batch = [page(offset)];
    if (offset + PAGE < total) batch.push(page(offset + PAGE));
    for (const { data } of await Promise.all(batch)) entries.push(...data.map(entry));
  }
  return entries;
}

/**
 * Every genre on a song, from the unpaginated `/genres` in one read. Neither
 * this nor a person carries a `lastModified`: a song deleted, or a credit or
 * genre removed from one, changes the page and leaves no date behind, so any
 * date derived from the songs would claim the page older than it is.
 */
async function genreEntries(): Promise<Entry[]> {
  const { data } = await apiFetch<ListResponse<Genre>>("/api/v1/genres", guestRead());
  return data.flatMap((genre) => {
    // Thrown, not dropped, as a song with no slug is.
    if (!genre.slug) throw new Error(`genre ${genre.id} has no slug`);
    // The API omits a count of zero.
    return (genre.song_count ?? 0) > 0
      ? [{ url: `${SITE_ORIGIN}${genrePageHref(genre.slug)}` }]
      : [];
  });
}

/** A person's page, under the address their catalog page names as canonical. */
function personEntry(person: CreditedPerson): Entry {
  if (!isUuid(person.id)) throw new Error(`credited person has no usable id: ${person.id}`);
  return { url: `${SITE_ORIGIN}${personPageHref(person.id)}` };
}

function songEntry(song: SongAddress): Entry {
  if (!song.slug || !song.updated_at) throw new Error("Incomplete song address");
  return { url: `${SITE_ORIGIN}${songHref(song)}`, lastModified: song.updated_at };
}

function listEntry(list: PublicList): Entry {
  return { url: `${SITE_ORIGIN}${listHref(list.id)}`, lastModified: list.updated_at };
}
