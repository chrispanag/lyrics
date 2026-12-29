import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { HydrationBoundary, QueryClient, dehydrate } from "@tanstack/react-query";
import { cache } from "react";

import { guestRead, isNotFound } from "@/api/client";
import { queries } from "@/api/hooks";
import {
  type CatalogView,
  catalogPageHref,
  catalogPageNumber,
  catalogView,
  genrePageHref,
  personPageHref,
  viewGenre,
} from "@/lib/browse";
import { catalogPreview } from "@/lib/searchMetadata";
import { websiteJsonLd } from "@/lib/jsonLd";
import { type NextSearchParams, isUuid, searchFrom } from "@/lib/listContext";
import { requestMessages } from "@/i18n/server";
import { OG_BASE, SITE_NAME } from "@/lib/site";
import { BrowsePage } from "@/routes/BrowsePage";
import { SongsPane } from "@/routes/SongsPane";

interface Props {
  searchParams: Promise<NextSearchParams>;
}

const requestClient = cache(
  () =>
    new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
    }),
);

async function viewOf(searchParams: Promise<NextSearchParams>): Promise<CatalogView> {
  const params = searchFrom(await searchParams);
  if (catalogPageNumber(params) === null || params.getAll("page").length > 1) notFound();
  if (params.get("page") === "1") {
    params.delete("page");
    permanentRedirect(params.size ? `/?${params}` : "/");
  }
  return catalogView(params);
}

const readNamed = cache(async (client: QueryClient, personId: string) => {
  const askPerson = isUuid(personId);
  const genres = queries.genres(guestRead());
  const person = queries.person(personId, askPerson ? guestRead() : undefined);
  await Promise.all([
    client.prefetchQuery(genres),
    askPerson ? client.prefetchQuery(person) : undefined,
  ]);
  return {
    genres: client.getQueryData(genres.queryKey)?.data,
    person: client.getQueryData(person.queryKey),
    personUnknown: !askPerson || isNotFound(client.getQueryState(person.queryKey)?.error),
  };
});

const readDescription = cache(async (client: QueryClient, id: string) => {
  const query = queries.genreDescription(id, guestRead());
  await client.prefetchQuery(query);
  return client.getQueryData(query.queryKey);
});

async function namedOf(view: CatalogView, client = requestClient()) {
  const { genres, person, personUnknown } = await readNamed(client, view.personId);
  const genre = viewGenre(view, genres);
  const genreDescription =
    genre && view.subject === "genre" ? await readDescription(client, genre.id) : undefined;
  return {
    genre,
    genreDescription,
    person,
    personUnknown,
    genreUnknown: Boolean(genres) && !genre,
  };
}

type Named = Awaited<ReturnType<typeof namedOf>>;

function canonicalOf(view: CatalogView, named: Named): string | undefined {
  if (view.language) return undefined;
  switch (view.subject) {
    case "catalog":
      return "/";
    case "person":
      return named.personUnknown
        ? undefined
        : personPageHref(named.person?.id ?? canonicalUuid(view.personId), named.person?.slug);
    case "genre":
      return named.genreUnknown || (named.genre && !named.genre.song_count)
        ? undefined
        : genrePageHref(view.genreSlug);
    default:
      return undefined;
  }
}

function canonicalUuid(id: string): string {
  const hex = id.toLowerCase().replaceAll("-", "");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const view = await viewOf(searchParams);
  const named = await namedOf(view);
  const t = await requestMessages();
  const preview = catalogPreview(view, named, t);
  const base = canonicalOf(view, named);
  const canonical = base && catalogPageHref(base, view.page);

  return {
    ...(preview?.description ? { description: preview.description } : {}),
    ...(canonical ? { alternates: { canonical } } : { robots: { index: false, follow: true } }),
    openGraph: {
      ...OG_BASE,
      type: "website",
      ...(canonical ? { url: canonical } : {}),
      title: preview?.title ?? SITE_NAME,
      description: preview?.description ?? t.siteSummary,
      ...(preview?.locale ? { locale: preview.locale } : {}),
    },
  };
}

export default async function CatalogPage({ searchParams }: Props) {
  const view = await viewOf(searchParams);
  const client = requestClient();
  if (view.subject === "person" && !view.language && !(await searchParams).sort) {
    const { person } = await readNamed(client, view.personId);
    if (person?.slug && person.song_count) {
      permanentRedirect(catalogPageHref(personPageHref(person.id, person.slug), view.page));
    }
  }
  if (view.subject === "genre" && !view.language && !(await searchParams).sort) {
    const { genre } = await namedOf(view);
    if (genre?.song_count) permanentRedirect(catalogPageHref(genrePageHref(genre.slug), view.page));
  }
  const songs = queries.songPages(view.filters, guestRead());
  await Promise.all([client.prefetchInfiniteQuery(songs), namedOf(view, client)]);

  const first = client.getQueryData(songs.queryKey)?.pages[0];
  if (view.page > 1 && first?.data.length === 0) notFound();

  return (
    <>
      <link rel="service-doc" href="/developers" />
      <link rel="service-desc" type="application/json" href="/openapi.json" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: websiteJsonLd() }} />
      <HydrationBoundary state={dehydrate(client)}>
        <SongsPane catalog={<BrowsePage />} />
      </HydrationBoundary>
    </>
  );
}
