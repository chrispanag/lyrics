import { directories } from "@/lib/directories";
import { releaseDecades } from "@/api/releaseYears";
import type { MetadataRoute } from "next";

import { apiFetch, guestRead } from "@/api/client";
import { guestPages } from "@/api/guestPages";
import { genrePageHref, personPageHref } from "@/lib/browse";
import { isUuid, listHref, songHref } from "@/lib/listContext";
import { SITE_ORIGIN } from "@/lib/site";
import type { CreditedPerson, Genre, ListResponse, PublicList, Song } from "@/lib/types";

type SongAddress = Pick<Song, "slug" | "updated_at">;
type Entry = MetadataRoute.Sitemap[number];

const freshness = 5 * 60 * 1000;

// Share one walk per server process. Only retain validated, public catalog
// addresses. Never cache the home-only fallback or a public list URL.
export function createSitemap() {
  let cached: { entries: Entry[]; expires: number } | undefined;
  let loading: Promise<Entry[]> | undefined;

  function catalog() {
    if (cached && Date.now() < cached.expires) return cached.entries;
    loading ??= catalogEntries()
      .then(({ entries, complete }) => {
        if (complete) cached = { entries, expires: Date.now() + freshness };
        return entries;
      })
      .finally(() => {
        loading = undefined;
      });
    return loading;
  }

  return async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const home = { url: `${SITE_ORIGIN}/` };
    try {
      const [entries, lists] = await Promise.all([
        catalog(),
        guestPages<PublicList>("/api/v1/public-lists"),
      ]);
      return [home, ...entries, ...lists.map(listEntry)];
    } catch (caught) {
      console.error("sitemap: could not enumerate the catalog", caught);
      return [home];
    }
  };
}

async function catalogEntries() {
  const [genres, people, songs, decades] = await Promise.all([
    genreEntries(),
    guestPages<CreditedPerson>("/api/v1/credited-people"),
    songAddresses(),
    // Older APIs can omit this endpoint during rolling deployments.
    releaseDecades().catch((error) => {
      console.error("Could not load release years", error);
      return null;
    }),
  ]);
  for (const { years } of decades ?? []) {
    for (const { year } of years) {
      if (!Number.isInteger(year) || year < 1000 || year > 2200)
        throw new Error("Invalid release year");
    }
  }
  const entries = [
    { url: `${SITE_ORIGIN}/catalog` },
    ...(people.length ? directories.map(({ href }) => ({ url: SITE_ORIGIN + href })) : []),
    ...genres,
    ...(decades ?? []).flatMap(({ start, years }) => [
      { url: `${SITE_ORIGIN}/decades/${start}` },
      ...years.map(({ year }) => ({ url: `${SITE_ORIGIN}/years/${year}` })),
    ]),
    ...people.map(personEntry),
    ...songs.map(songEntry),
  ];
  return { entries, complete: decades !== null };
}

// A rolling deploy may still route any request to an API that
// ignores cursor. Restart its offset walk rather than publishing one page.
async function songAddresses(): Promise<SongAddress[]> {
  const path = "/api/v1/song-addresses";
  const songs: SongAddress[] = [];
  let cursor = "start";
  while (cursor) {
    const page = await apiFetch<{ data: SongAddress[]; next: string } | ListResponse<SongAddress>>(
      `${path}?cursor=${cursor}&limit=100`,
      guestRead(),
    );
    if ("meta" in page) return guestPages<SongAddress>(path);
    if (
      typeof page.next !== "string" ||
      !Array.isArray(page.data) ||
      (page.next !== "" &&
        (!isUuid(page.next) || !page.data.length || (cursor !== "start" && page.next <= cursor)))
    )
      throw new Error("Invalid song address batch");
    songs.push(...page.data);
    cursor = page.next;
  }
  return songs;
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
  return { url: `${SITE_ORIGIN}${personPageHref(person.id, person.slug)}` };
}

function songEntry(song: SongAddress): Entry {
  if (!song.slug || !song.updated_at) throw new Error("Incomplete song address");
  return { url: `${SITE_ORIGIN}${songHref(song)}`, lastModified: song.updated_at };
}

function listEntry(list: PublicList): Entry {
  if (!list.id || !list.updated_at) throw new Error("Incomplete list address");
  return { url: `${SITE_ORIGIN}${listHref(list.id)}`, lastModified: list.updated_at };
}
