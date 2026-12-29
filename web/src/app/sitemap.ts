import { directories } from "@/lib/directories";
import { optionalDecades } from "@/api/releaseYears";
import type { MetadataRoute } from "next";

import { apiFetch, guestRead } from "@/api/client";
import { guestPages } from "@/api/guestPages";
import { genrePageHref, personPageHref } from "@/lib/browse";
import { isUuid, listHref, songHref } from "@/lib/listContext";
import { SITE_ORIGIN } from "@/lib/site";
import type { CreditedPerson, Genre, ListResponse, PublicList, Song } from "@/lib/types";

export const dynamic = "force-dynamic";

type SongAddress = Pick<Song, "slug" | "updated_at">;
type Entry = MetadataRoute.Sitemap[number];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const home = { url: `${SITE_ORIGIN}/` };
  try {
    const [genres, people, songs, lists, decades] = await Promise.all([
      genreEntries(),
      guestPages<CreditedPerson>("/api/v1/credited-people"),
      guestPages<SongAddress>("/api/v1/song-addresses"),
      guestPages<PublicList>("/api/v1/public-lists"),
      optionalDecades(),
    ]);
    return [
      home,
      { url: `${SITE_ORIGIN}/catalog` },
      ...(people.length ? directories.map(({ href }) => ({ url: SITE_ORIGIN + href })) : []),
      ...genres,
      ...decades.flatMap(({ start, years }) => [
        { url: `${SITE_ORIGIN}/decades/${start}` },
        ...years.map(({ year }) => ({ url: `${SITE_ORIGIN}/years/${year}` })),
      ]),
      ...people.map(personEntry),
      ...songs.map(songEntry),
      ...lists.map(listEntry),
    ];
  } catch (caught) {
    console.error("sitemap: could not enumerate the catalog", caught);
    return [home];
  }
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
  return { url: `${SITE_ORIGIN}${listHref(list.id)}`, lastModified: list.updated_at };
}
