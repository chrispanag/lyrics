import { optionalDecades } from "@/api/releaseYears";
import { ChevronRight, MicVocal, Music2, PenLine, Users } from "lucide-react";

import { apiFetch, guestRead } from "@/api/client";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { pageTitle, titleFace } from "@/components/textStyles";
import { genrePageHref } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { directories } from "@/lib/directories";
import { songCount } from "@/lib/format";
import { OG_BASE } from "@/lib/site";
import type { Genre, ListResponse } from "@/lib/types";

const title = "Κατάλογος ελληνικών τραγουδιών";
const description =
  "Βρείτε τραγούδια και στίχους ανά ερμηνευτή, συνθέτη, στιχουργό ή μουσικό είδος. Περιηγηθείτε στον κατάλογο ανά δεκαετία και έτος κυκλοφορίας.";
export const metadata = {
  description,
  alternates: { canonical: "/catalog" },
  openGraph: { ...OG_BASE, locale: "el_GR", title, description, type: "website", url: "/catalog" },
};

const icons = { "": Users, performer: MicVocal, composer: Music2, lyricist: PenLine };

export default async function CatalogIndex() {
  const [{ data }, decades] = await Promise.all([
    apiFetch<ListResponse<Genre>>("/api/v1/genres", guestRead()),
    optionalDecades(),
  ]);
  const genres = data
    .filter((genre) => genre.slug && genre.song_count)
    .sort((a, b) => a.name.localeCompare(b.name, "el"));

  return (
    <Page width="content">
      <PageTitle name={title} />
      <h1 className={pageTitle}>Catalog</h1>
      <section className="mt-7">
        <h2 className={cn(titleFace, "mb-3 text-2xl")}>People</h2>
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
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="font-medium">{title}</span>
                <ChevronRight
                  aria-hidden
                  className="ml-auto size-4 text-fg-muted group-hover:text-fg-accent"
                />
              </a>
            );
          })}
        </div>
      </section>
      <section className="mt-9">
        <h2 className={cn(titleFace, "mb-2 text-2xl")}>Genres</h2>
        {genres.length === 0 && <p className="text-fg-muted">No songs have genres yet.</p>}
        <ul className="divide-y divide-line">
          {genres.map((genre) => (
            <li key={genre.id}>
              <a
                className="flex items-center gap-3 py-4 hover:text-fg-accent"
                href={genrePageHref(genre.slug)}
              >
                <span className="min-w-0 break-words font-medium">{genre.name}</span>
                <span className="ml-auto shrink-0 text-sm text-fg-muted">
                  {songCount(genre.song_count ?? 0)}
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
              </a>
            </li>
          ))}
        </ul>
      </section>
      {decades.length > 0 && (
        <section className="mt-9" id="decades">
          <h2 className={cn(titleFace, "mb-3 text-2xl")}>Decades</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {decades.map(({ start, total }) => (
              <li key={start}>
                <a
                  href={`/decades/${start}`}
                  className="group flex items-center justify-between gap-2 rounded-control border border-line px-4 py-3 hover:bg-subtle"
                >
                  <span>
                    <span className={cn(titleFace, "block text-xl group-hover:text-fg-accent")}>
                      {start}s
                    </span>
                    <span className="text-sm text-fg-muted">{songCount(total)}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 text-fg-muted" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
