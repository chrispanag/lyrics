import { ArrowLeft } from "lucide-react";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { apiFetch, guestRead, toQuery } from "@/api/client";
import { CatalogEditor } from "@/components/CatalogEditor";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, titleFace } from "@/components/textStyles";
import {
  catalogPageHref,
  catalogPageNumber,
  genrePageHref,
  PAGE_SIZE,
  personPageHref,
} from "@/lib/browse";
import { cn } from "@/lib/cn";
import { songByline } from "@/lib/credits";
import { songCount } from "@/lib/format";
import { type NextSearchParams, searchFrom } from "@/lib/listContext";
import { genrePreview } from "@/lib/searchMetadata";
import { OG_BASE } from "@/lib/site";
import type { Genre, ListResponse, Person, Song } from "@/lib/types";
import { ArchiveSongs } from "../../ArchiveSongs";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<NextSearchParams>;
};

const loadGenre = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) notFound();
  const { data } = await apiFetch<ListResponse<Genre>>("/api/v1/genres", guestRead());
  const genre = data.find((g) => g.slug === slug);
  if (!genre?.song_count) notFound();
  const { description } = await apiFetch<{ description: string }>(
    `/api/v1/genres/${genre.id}/description`,
    guestRead(),
  ).catch(() => ({ description: genre.description ?? "" }));
  return { ...genre, description, song_count: genre.song_count };
});

async function genrePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = searchFrom(await searchParams);
  const page = catalogPageNumber(query);
  if (!page || query.getAll("page").length > 1) notFound();
  const genre = await loadGenre(slug);
  if ((page - 1) * PAGE_SIZE >= genre.song_count) notFound();
  const base = genrePageHref(slug);
  if (query.get("page") === "1") permanentRedirect(base);
  return { page, genre, base, preview: genrePreview(genre, page) };
}

export async function generateMetadata(props: Props) {
  const { base, page, preview } = await genrePage(props);
  const canonical = catalogPageHref(base, page);
  return {
    description: preview.description,
    alternates: { canonical },
    openGraph: { ...OG_BASE, ...preview, type: "website", url: canonical },
  };
}

type Artist = Pick<Person, "id" | "name"> & { slug: string; song_count: number };

async function featuredArtists(slug: string) {
  try {
    const { data } = await apiFetch<ListResponse<Artist>>(
      `/api/v1/genres/${slug}/artists`,
      guestRead(),
    );
    return data;
  } catch (error) {
    // The song list is still useful if the optional ranking is unavailable.
    console.error("Could not load genre artists", error);
    return [];
  }
}

export default async function GenrePage(props: Props) {
  const { page, genre, base, preview } = await genrePage(props);
  const query = toQuery({
    genre_slug: genre.slug,
    sort: "newest",
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const [songs, artists] = await Promise.all([
    apiFetch<ListResponse<Song>>(`/api/v1/songs${query}`, guestRead()),
    page === 1 ? featuredArtists(genre.slug) : [],
  ]);
  if (!songs.data.length) notFound();
  const intro = page === 1 && genre.description;
  return (
    <Page width="content">
      <PageTitle name={preview.title} />
      <a
        href="/catalog"
        className={linkClasses("muted", "inline-flex items-center gap-2 py-2 text-sm")}
      >
        <ArrowLeft aria-hidden className="size-4" />
        Catalog
      </a>
      <header className="my-8">
        <h1 className={cn(titleFace, "text-4xl sm:text-5xl")}>{genre.name}</h1>
        <p className="mt-2 text-fg-muted">{songCount(songs.meta.total)}</p>
        {intro && (
          <p lang="el" className="mt-5 max-w-prose whitespace-pre-wrap break-words leading-relaxed">
            {intro}
          </p>
        )}
        {page === 1 && <CatalogEditor genre={genre} />}
      </header>
      {artists.length > 0 && (
        <section className="mb-9">
          <h2 className={cn(titleFace, "mb-3 text-2xl")}>Artists and writers</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {artists.map((artist) => (
              <li key={artist.id}>
                <a
                  href={personPageHref(artist.id, artist.slug)}
                  className="group flex h-full items-center justify-between gap-3 rounded-control border border-line px-3 py-3 hover:bg-subtle"
                >
                  <span className="min-w-0 break-words font-medium group-hover:text-fg-accent">
                    {artist.name}
                  </span>
                  <span className="shrink-0 text-sm text-fg-muted">
                    {songCount(artist.song_count)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ArchiveSongs
        songs={songs}
        page={page}
        base={base}
        order="Newest additions first"
        subtitle={songByline}
      />
    </Page>
  );
}
