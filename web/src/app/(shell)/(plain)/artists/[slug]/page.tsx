import { ArrowLeft, ChevronRight } from "lucide-react";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import { apiFetch, guestRead, isNotFound, toQuery } from "@/api/client";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, titleFace } from "@/components/textStyles";
import { catalogPageHref, catalogPageNumber, PAGE_SIZE, personPageHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { songCount } from "@/lib/format";
import { type NextSearchParams, searchFrom, songHref } from "@/lib/listContext";
import { artistPreview } from "@/lib/searchMetadata";
import { OG_BASE } from "@/lib/site";
import type { ListResponse, Person, Song } from "@/lib/types";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<NextSearchParams>;
};

const loadArtist = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) notFound();
  try {
    return await apiFetch<Person>(`/api/v1/people/by-slug/${slug}`, guestRead());
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
});

async function artistPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = searchFrom(await searchParams);
  const page = catalogPageNumber(query);
  if (!page || query.getAll("page").length > 1) notFound();
  const person = await loadArtist(slug);
  if (!person.song_count || (page - 1) * PAGE_SIZE >= person.song_count) notFound();
  const base = personPageHref(person.id, slug);
  if (query.get("page") === "1") permanentRedirect(base);
  return { person, page, base, preview: artistPreview(person, page) };
}

export async function generateMetadata(props: Props) {
  const { base, page, preview } = await artistPage(props);
  const canonical = catalogPageHref(base, page);
  return {
    description: preview.description,
    alternates: { canonical },
    openGraph: { ...OG_BASE, ...preview, type: "website", url: canonical },
  };
}

function roles(song: Song, id: string) {
  const credits = song.credits.filter((c) => c.person_id === id);
  return [
    song.recordings.some((r) => r.performers.some((p) => p.person_id === id)) && "Performer",
    credits.some((c) => c.role === "composer") && "Composer",
    credits.some((c) => c.role === "lyricist") && "Lyricist",
  ]
    .filter(Boolean)
    .join(" · ");
}

export default async function ArtistPage(props: Props) {
  const { person, page, base, preview } = await artistPage(props);
  const query = toQuery({
    person: person.id,
    sort: "newest",
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const { data, meta } = await apiFetch<ListResponse<Song>>(`/api/v1/songs${query}`, guestRead());
  if (!data.length) notFound();
  const initials = person.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toLocaleUpperCase("el");

  return (
    <Page width="content">
      <PageTitle name={preview.title} />
      <a
        href="/people"
        className={linkClasses("muted", "inline-flex items-center gap-2 py-2 text-sm")}
      >
        <ArrowLeft aria-hidden className="size-4" />
        Artists and writers
      </a>
      <header className="my-8 flex items-center gap-5 sm:my-11 sm:gap-7">
        <div
          aria-hidden
          className="grid size-20 shrink-0 place-items-center rounded-full bg-accent-subtle text-fg-accent-subtle sm:size-28"
        >
          <span
            className={cn(
              titleFace,
              "grid size-[86%] place-items-center rounded-full border border-current/20 text-2xl sm:text-4xl",
            )}
          >
            {initials}
          </span>
        </div>
        <div className="min-w-0">
          <h1 className={cn(titleFace, "text-3xl sm:text-5xl")}>{person.name}</h1>
          <p className="mt-2 text-fg-muted">{songCount(meta.total)}</p>
        </div>
      </header>
      <div className="flex items-baseline justify-between border-b border-line pb-3">
        <h2 className={cn(titleFace, "text-2xl")}>Songs</h2>
        <span className="text-sm text-fg-muted">Newest additions first</span>
      </div>
      <ul className="divide-y divide-line">
        {data.map((song) => (
          <li key={song.id}>
            <a href={songHref(song)} className="group flex items-center gap-4 py-4">
              <div className="min-w-0 flex-1">
                <h3
                  lang={song.language}
                  className="break-words font-semibold group-hover:text-fg-accent"
                >
                  {song.title}
                </h3>
                <p className="mt-1 text-sm text-fg-muted">{roles(song, person.id)}</p>
              </div>
              {song.release_year && (
                <span className="text-sm text-fg-muted tabular-nums">{song.release_year}</span>
              )}
              <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      {meta.total > PAGE_SIZE && (
        <nav aria-label="Song pages" className="mt-5 flex items-center justify-between text-sm">
          {page > 1 && (
            <a rel="prev" className={linkClasses()} href={catalogPageHref(base, page - 1)}>
              Previous page
            </a>
          )}
          <span className="text-fg-muted">
            Page {page} of {Math.ceil(meta.total / PAGE_SIZE)}
          </span>
          {page * PAGE_SIZE < meta.total && (
            <a rel="next" className={linkClasses()} href={catalogPageHref(base, page + 1)}>
              Next page
            </a>
          )}
        </nav>
      )}
    </Page>
  );
}
