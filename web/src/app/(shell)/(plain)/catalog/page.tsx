import { optionalDecades } from "@/api/releaseYears";
import { requestMessages } from "@/i18n/server";
import { ChevronRight, MicVocal, Music2, PenLine, Users } from "lucide-react";

import { apiFetch, guestRead } from "@/api/client";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { pageTitle, titleFace } from "@/components/textStyles";
import { genrePageHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { directories } from "@/lib/directories";
import { OG_BASE } from "@/lib/site";
import type { Genre, ListResponse } from "@/lib/types";

export async function generateMetadata() {
  const { catalogTitle: title, locale, catalogDescription: description } = await requestMessages();
  return {
    description,
    alternates: { canonical: "/catalog" },
    openGraph: {
      ...OG_BASE,
      locale: locale === "el" ? "el_GR" : "en_US",
      title,
      description,
      type: "website",
      url: "/catalog",
    },
  };
}
const icons = { "": Users, performer: MicVocal, composer: Music2, lyricist: PenLine };

export default async function CatalogIndex() {
  const t = await requestMessages();
  const [{ data }, decades] = await Promise.all([
    apiFetch<ListResponse<Genre>>("/api/v1/genres", guestRead()),
    optionalDecades(),
  ]);
  const genres = data
    .filter((genre) => genre.slug && genre.song_count)
    .sort((a, b) => a.name.localeCompare(b.name, "el"));

  return (
    <Page width="content">
      <PageTitle name={t.catalogTitle} />
      <h1 className={pageTitle}>{t.catalog}</h1>
      <section className="mt-7">
        <h2 className={cn(titleFace, "mb-3 text-2xl")}>{t.people}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {directories.map(({ title, href, role }) => {
            const Icon = icons[role];
            return (
              <a
                key={href}
                href={href}
                className="group flex items-center gap-3 rounded-control border border-line p-3 transition-colors hover:bg-subtle"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-subtle text-fg-accent-subtle">
                  <Icon aria-hidden className="catalog-icon size-5" />
                </span>
                <span className="font-medium">{t[title]}</span>
                <ChevronRight
                  aria-hidden
                  className="browse-arrow ml-auto size-4 text-fg-muted group-hover:text-fg-accent"
                />
              </a>
            );
          })}
        </div>
      </section>
      <section className="mt-9">
        <h2 className={cn(titleFace, "mb-2 text-2xl")}>{t.genres}</h2>
        {genres.length === 0 && <p className="text-fg-muted">{t.noGenreSongs}</p>}
        <ul className="divide-y divide-line">
          {genres.map((genre) => (
            <li key={genre.id}>
              <a
                className="flex items-center gap-3 py-4 hover:text-fg-accent"
                href={genrePageHref(genre.slug)}
              >
                <span className="min-w-0 break-words font-medium">{genre.name}</span>
                <span className="ml-auto shrink-0 text-sm text-fg-muted">
                  {t.songCount(genre.song_count ?? 0)}
                </span>
                <ChevronRight aria-hidden className="browse-arrow size-4 shrink-0 text-fg-muted" />
              </a>
            </li>
          ))}
        </ul>
      </section>
      {decades.length > 0 && (
        <section className="mt-9" id="decades">
          <h2 className={cn(titleFace, "mb-3 text-2xl")}>{t.decades}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {decades.map(({ start, total }) => (
              <li key={start}>
                <a
                  href={`/decades/${start}`}
                  className="group flex items-center justify-between gap-2 rounded-control border border-line px-4 py-3 hover:bg-subtle"
                >
                  <span>
                    <span className={cn(titleFace, "block text-xl group-hover:text-fg-accent")}>
                      {t.decade(start)}
                    </span>
                    <span className="text-sm text-fg-muted">{t.songCount(total)}</span>
                  </span>
                  <ChevronRight aria-hidden className="browse-arrow size-4 text-fg-muted" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
