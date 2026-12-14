import type { MetadataRoute } from "next";

import { apiFetch, guestRead } from "@/api/client";
import { guestPages } from "@/api/guestPages";
import { genrePageHref, personPageHref } from "@/lib/browse";
import { isUuid, listHref, songHref } from "@/lib/listContext";
import { decadeHref, indexArchive, releaseDecades, yearHref } from "@/lib/releaseYears";
import { SITE_ORIGIN } from "@/lib/site";
import type { CreditedPerson, Genre, ListResponse, PublicList, Song } from "@/lib/types";

// Absolute URLs throughout: `metadataBase` is not read here.

// Without this the sitemap is evaluated at build time, with no API, and ships
// empty until the next deploy.
export const dynamic = "force-dynamic";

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
    const [genres, people, songs, lists, decades] = await Promise.all([
      genreEntries(),
      guestPages<CreditedPerson>("/api/v1/credited-people"),
      guestPages<SongAddress>("/api/v1/song-addresses"),
      guestPages<PublicList>("/api/v1/public-lists"),
      releaseDecades(),
    ]);
    return [
      home,
      { url: `${SITE_ORIGIN}/catalog` },
      ...(people.length ? [{ url: `${SITE_ORIGIN}/people` }] : []),
      ...genres,
      ...decades
        .filter((d) => indexArchive(d))
        .flatMap((d) => [
          { url: SITE_ORIGIN + decadeHref(d.year) },
          ...d.years
            .filter((y) => indexArchive(d, y))
            .map((y) => ({ url: SITE_ORIGIN + yearHref(y.year) })),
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
  return { url: `${SITE_ORIGIN}${listHref(list.id)}`, lastModified: list.updated_at };
}
