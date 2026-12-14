import { ArrowLeft, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { apiFetch, guestRead, toQuery } from "@/api/client";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, titleFace } from "@/components/textStyles";
import { PAGE_SIZE } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { songByline } from "@/lib/credits";
import { songCount } from "@/lib/format";
import { decadeHref, yearHref } from "@/lib/releaseYears";
import { archive, type ArchiveProps, type Kind } from "./releaseArchive";
import type { ListResponse, Song } from "@/lib/types";
import { ArchiveSongs } from "./ArchiveSongs";

export async function ArchivePage({ kind, ...props }: ArchiveProps & { kind: Kind }) {
  const { base, start, page, single, title, total, decade, decades } = await archive(kind, props);
  const query = toQuery({
    year_from: start,
    year_to: single ? start : start + 9,
    sort: "title",
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const songs = await apiFetch<ListResponse<Song>>(`/api/v1/songs${query}`, guestRead());
  if (!songs.data.length) notFound();
  const years = decades.flatMap((d) => d.years);
  const i = years.findIndex((y) => y.year === start);
  const prev = years[i - 1];
  const next = years[i + 1];
  return (
    <Page width="content">
      <PageTitle name={title} />
      <a
        href={single ? decadeHref(decade.year) : "/catalog"}
        className={linkClasses("muted", "inline-flex items-center gap-2 py-2 text-sm")}
      >
        <ArrowLeft aria-hidden className="size-4" />
        {single ? `${decade.year}s` : "Catalog"}
      </a>
      <header className="mt-7 mb-6">
        <h1 className={cn(titleFace, "text-5xl sm:text-6xl")}>
          {start}
          {!single && <span className="text-fg-accent">s</span>}
        </h1>
        <p className="mt-2 text-fg-muted">{songCount(total)}</p>
      </header>
      {single ? (
        <nav className="mb-9 flex items-center" aria-label="Adjacent years">
          {prev && (
            <a
              className={linkClasses("muted", "inline-flex items-center gap-2 py-2")}
              href={yearHref(prev.year)}
            >
              <ArrowLeft className="size-4" aria-hidden />
              {prev.year}
            </a>
          )}
          {next && (
            <a
              className={linkClasses("muted", "ml-auto inline-flex items-center gap-2 py-2")}
              href={yearHref(next.year)}
            >
              {next.year}
              <ArrowRight className="size-4" aria-hidden />
            </a>
          )}
        </nav>
      ) : (
        <nav className="mb-10" aria-label="Years">
          <ul className="grid grid-cols-5 gap-1 sm:gap-2">
            {decade.years.map((y) => (
              <li key={y.year}>
                <a
                  className="block rounded-control bg-accent-subtle px-0.5 py-3 text-center text-fg-accent-subtle hover:underline"
                  href={yearHref(y.year)}
                >
                  <span className="font-semibold tabular-nums">{y.year}</span>
                  <span className="block text-xs">{songCount(y.song_count)}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <ArchiveSongs
        songs={songs}
        page={page}
        base={base}
        order="Alphabetical"
        subtitle={songByline}
      />
    </Page>
  );
}
