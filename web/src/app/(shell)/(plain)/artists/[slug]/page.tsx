import type { Messages } from "@/i18n/messages";
import { ArrowLeft } from "lucide-react";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import { apiFetch, guestRead, isNotFound, toQuery } from "@/api/client";
import { CatalogEditor } from "@/components/CatalogEditor";
import { artistPhoto, displayDate } from "@/lib/artist";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, titleFace } from "@/components/textStyles";
import { catalogPageHref, catalogPageNumber, PAGE_SIZE, personPageHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { requestMessages } from "@/i18n/server";
import { type NextSearchParams, searchFrom } from "@/lib/listContext";
import { artistPreview } from "@/lib/searchMetadata";
import { OG_BASE } from "@/lib/site";
import type { ListResponse, Person, Song } from "@/lib/types";

import { ArchiveSongs } from "../../ArchiveSongs";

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
  const t = await requestMessages();
  return { t, person, page, base, preview: artistPreview(t, person, page) };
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

function roles(t: Messages, song: Song, id: string) {
  const credits = song.credits.filter((c) => c.person_id === id);
  return [
    song.recordings.some((r) => r.performers.some((p) => p.person_id === id)) && t.performer,
    credits.some((c) => c.role === "composer") && t.composer,
    credits.some((c) => c.role === "lyricist") && t.lyricist,
  ]
    .filter(Boolean)
    .join(" · ");
}

export default async function ArtistPage(props: Props) {
  const { t, person, page, base, preview } = await artistPage(props);
  const query = toQuery({
    person: person.id,
    sort: "newest",
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const songs = await apiFetch<ListResponse<Song>>(`/api/v1/songs${query}`, guestRead());
  if (!songs.data.length) notFound();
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
        <ArrowLeft aria-hidden className="browse-arrow size-4" />
        {t.artists}
      </a>
      <header className="my-8 flex items-center gap-5 sm:my-11 sm:gap-7">
        {person.photo_updated_at ? (
          <img
            alt=""
            src={artistPhoto(person)}
            className="size-20 shrink-0 rounded-full object-cover grayscale sm:size-28"
          />
        ) : (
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
        )}
        <div className="min-w-0 break-words">
          <h1 className={cn(titleFace, "text-3xl sm:text-5xl")}>{person.name}</h1>
          {person.nicknames?.length ? (
            <p className="mt-2">
              {t.alsoKnownAs} {person.nicknames.join(" · ")}
            </p>
          ) : null}
          {(person.birth_date || person.death_date) && (
            <p className="mt-2 text-sm text-fg-muted">
              {[
                person.birth_date && `${t.born} ${displayDate(person.birth_date, t.locale)}`,
                person.death_date && `${t.died} ${displayDate(person.death_date, t.locale)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          <p className="mt-2 text-fg-muted">{t.songCount(songs.meta.total)}</p>
          <CatalogEditor person={person} />
        </div>
      </header>
      {person.bio && (
        <p className="mb-8 whitespace-pre-wrap break-words leading-relaxed">{person.bio}</p>
      )}
      <ArchiveSongs
        t={t}
        songs={songs}
        page={page}
        base={base}
        order={t.newestFirst}
        subtitle={(song) => roles(t, song, person.id)}
      />
    </Page>
  );
}
