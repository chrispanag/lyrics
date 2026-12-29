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

async function genreEntries(): Promise<Entry[]> {
  const { data } = await apiFetch<ListResponse<Genre>>("/api/v1/genres", guestRead());
  return data.flatMap((genre) => {
    if (!genre.slug) throw new Error(`genre ${genre.id} has no slug`);
    return (genre.song_count ?? 0) > 0
      ? [{ url: `${SITE_ORIGIN}${genrePageHref(genre.slug)}` }]
      : [];
  });
}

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
