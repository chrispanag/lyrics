import { alternativeTitle } from "./alternativeTitle";
import { groupCredits } from "./credits";
import { listHref, songHref } from "./listContext";
import { SITE_NAME, SITE_ORIGIN, SITE_SUMMARY } from "./site";
import type { Recording, Song, SongList } from "./types";
import { watchUrl } from "./youtubeLinks";

const TAG_OPENER = /</g;

function scriptBody(value: unknown): string {
  return JSON.stringify(value).replace(TAG_OPENER, "\\u003c");
}

export function websiteJsonLd(): string {
  return scriptBody({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: `${SITE_ORIGIN}/`,
    inLanguage: ["el", "en"],
    keywords: ["song lyrics", "Greek songs"],
    mainEntity: {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      description: SITE_SUMMARY,
      url: `${SITE_ORIGIN}/`,
      applicationCategory: "MusicApplication",
      operatingSystem: "Web",
      isAccessibleForFree: true,
    },
  });
}

export function songJsonLd(song: Song, url: string): string {
  const credited = new Map(groupCredits(song.credits));
  const composer = people(credited.get("composer"));
  const lyricist = people(credited.get("lyricist"));

  const composition = {
    "@context": "https://schema.org",
    "@type": "MusicComposition",
    name: song.title,
    alternateName: alternativeTitle(song),
    url,
    inLanguage: song.language,
    composer: composer.length > 0 ? composer : undefined,
    lyricist: lyricist.length > 0 ? lyricist : undefined,
    recordedAs:
      song.recordings.length > 0
        ? song.recordings.map((item) => recording(song.title, item))
        : undefined,
    lyrics: song.lyrics ? { "@type": "CreativeWork", text: song.lyrics } : undefined,
  };

  return scriptBody(composition);
}

export function listJsonLd(list: SongList, origin: string): string {
  const songs = list.songs ?? [];
  return scriptBody({
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: list.name,
    description: list.description ?? undefined,
    url: `${origin}${listHref(list.id)}`,
    numberOfItems: songs.length,
    itemListElement: songs.map((song, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `${origin}${songHref(song)}`,
      name: song.title,
    })),
  });
}

function recording(title: string, item: Recording) {
  return {
    "@type": "MusicRecording",
    name: title,
    alternateName: item.label ?? undefined,
    byArtist: item.performers.length > 0 ? people(item.performers) : undefined,
    datePublished: item.release_year ? String(item.release_year) : undefined,
    url: item.youtube_video_id ? watchUrl(item.youtube_video_id) : undefined,
  };
}

function people(named: { name: string }[] | undefined) {
  return (named ?? []).map(({ name }) => ({ "@type": "Person", name }));
}
