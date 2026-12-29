import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import {
  type DehydratedState,
  HydrationBoundary,
  QueryClient,
  dehydrate,
} from "@tanstack/react-query";
import { cache } from "react";

import { apiFetch, guestRead, isNotFound } from "@/api/client";
import { keys } from "@/api/hooks";
import { songPreviewDescription, songPreviewTitle } from "@/lib/searchMetadata";
import { songJsonLd } from "@/lib/jsonLd";
import { songCanonicalHref, songHref, songRefIsId } from "@/lib/listContext";
import { OG_BASE, SITE_ORIGIN } from "@/lib/site";
import type { Song } from "@/lib/types";
import { SongDetailPage } from "@/routes/SongDetailPage";

function songApiPath(ref: string): string {
  return `/api/v1/songs/${encodeURIComponent(ref)}`;
}

const loadSong = cache(async (ref: string): Promise<Song | null> => {
  try {
    const song = await apiFetch<Song>(songApiPath(ref), guestRead());
    return song.slug ? song : null;
  } catch (caught) {
    if (isNotFound(caught)) notFound();
    return null;
  }
});

function cacheEntry(ref: string, song: Song): DehydratedState {
  const client = new QueryClient();
  client.setQueryData(keys.song(ref), song);
  return dehydrate(client);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const song = await loadSong(id);
  if (!song) return {};

  const description = songPreviewDescription(song);
  const path = songHref(song);

  return {
    description,
    alternates: {
      canonical: path,
      types: { "application/json": songApiPath(song.slug) },
    },
    openGraph: {
      ...OG_BASE,
      type: "music.song",
      url: path,
      title: songPreviewTitle(song),
      ...(song.language === "el" ? { locale: "el_GR" } : {}),
      description,
    },
  };
}

export default async function SongPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const song = await loadSong(id);

  if (song && songRefIsId(id)) {
    permanentRedirect(songCanonicalHref(song.slug, await searchParams));
  }

  return (
    <>
      {song && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: songJsonLd(song, `${SITE_ORIGIN}${songHref(song)}`),
          }}
        />
      )}
      <HydrationBoundary state={song ? cacheEntry(id, song) : undefined}>
        <SongDetailPage />
      </HydrationBoundary>
    </>
  );
}
