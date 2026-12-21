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

/*
 * The catalog, rendered on the server from the reads `BrowsePage` would make
 * on its first render, plus what only a server can say: which views are pages
 * worth indexing, and the site's own JSON-LD.
 *
 * The `@catalog` slot renders this beside the reading pane, through
 * `SongsPane`, which says from the address which pane shows (`listInView`).
 * The route's own page re-exports `generateMetadata`.
 */

interface Props {
  searchParams: Promise<NextSearchParams>;
}

/**
 * The request's query client, shared through `cache` by `generateMetadata` and
 * the render, so each read is made once per request. The reads are the hooks'
 * own `queries`, so what is handed over sits under the key the hook asks for.
 *
 * `prefetchQuery` never throws: a failed read is left out of the handover and
 * the browser asks again and says so in its own words — never a 500. No retry,
 * and a time budget per read (`guestRead`): a server render must not wait
 * out an outage. Fresh for the length of the request, so the second caller
 * reuses the first's answer — a success, that is; `readNamed` is what keeps a
 * failure from being asked twice.
 *
 * The API caches a bounded set of public reads. Keep Next's cache out
 * of this path so arbitrary queries never become persistent cache keys.
 */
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

/**
 * The genres and the person a view names, read into the request's client.
 * Shared through `cache` as well, because the client alone does not make a
 * read once: a query that failed holds no data, so `prefetchQuery` would ask
 * again, and the page would wait out a second timeout after `generateMetadata`
 * waited out the first. A person id the API could not parse names nobody, and
 * is not asked about.
 */
const readNamed = cache(async (client: QueryClient, personId: string) => {
  const askPerson = isUuid(personId);
  const genres = queries.genres(guestRead());
  // Only a read that is made starts a clock; the key is the same either way.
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

// Only the selected genre needs its introduction. Share even failed attempts
// between metadata and rendering so an outage costs one read budget.
const readDescription = cache(async (client: QueryClient, id: string) => {
  const query = queries.genreDescription(id, guestRead());
  await client.prefetchQuery(query);
  return client.getQueryData(query.queryKey);
});

/**
 * The genre and the person a view names, which is all its metadata needs, and
 * whether the API said either names nothing. Only the API's own `not_found`
 * counts, as on the song route: an outage must not deindex a page.
 */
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

/**
 * The address a view is canonical under, or none when it is not a page worth
 * a search result — which `noindex` says instead, never both, since the two
 * together contradict each other.
 *
 * The landing pages are the plain catalog, one person's songs and one genre's:
 * each a stable list a reader would search for by name. Each is canonical
 * under its own filter alone, so a sort is folded into it. Everything else is
 * `noindex, follow` — still crawled through for the songs it links to, never
 * listed itself: a search (an address space anyone can mint, of thin and
 * overlapping results), a language or a combination of filters, and a filter
 * the API says names nothing. A filter that could not be resolved for an
 * outage stays indexable.
 */
function canonicalOf(view: CatalogView, named: Named): string | undefined {
  if (view.language) return undefined;
  switch (view.subject) {
    case "catalog":
      return "/";
    case "person":
      // The person's own id, not the address's spelling of it: the API also
      // takes upper case and the undashed form, each a duplicate of this page.
      // Unread for an outage, the address's own spelling is normalized instead.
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

/** An id `isUuid` accepts, in the lower-case dashed form the API answers with. */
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

/**
 * What a crawler and a link preview are told about the view.
 *
 * Never return a `title`: `PageTitle` names the tab, from the same
 * `catalogPreview` as `og:title` here (CLAUDE.md, Head assets). Spreads `OG_BASE`
 * because a route's openGraph replaces the layout's wholesale. Waits on the
 * genre and the person only, never the songs page.
 */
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
  // Redirect bookmarked artist listings, but keep the interactive catalog
  // for searches, additional filters and explicit sort choices.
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

  // An empty page beyond the first is missing. A failed read still gets the
  // usual client retry, never a 404 for a temporary outage.
  const first = client.getQueryData(songs.queryKey)?.pages[0];
  if (view.page > 1 && first?.data.length === 0) notFound();

  return (
    <>
      <link rel="service-doc" href="/developers" />
      <link rel="service-desc" type="application/json" href="/openapi.json" />
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: `websiteJsonLd` returns its text already escaped.
        dangerouslySetInnerHTML={{ __html: websiteJsonLd() }}
      />
      {/* The server's reads, which the page renders from at once — here and
          in the browser's first render — with no second round trip. Only
          successful reads are dehydrated. */}
      <HydrationBoundary state={dehydrate(client)}>
        <SongsPane catalog={<BrowsePage />} />
      </HydrationBoundary>
    </>
  );
}
