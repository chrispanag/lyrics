import { ArrowLeft } from "lucide-react";
import { notFound, permanentRedirect } from "next/navigation";
import { apiFetch, guestRead, toQuery } from "@/api/client";
import { releaseDecades } from "@/api/releaseYears";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, titleFace } from "@/components/textStyles";
import { catalogPageHref, catalogPageNumber, PAGE_SIZE } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { songByline } from "@/lib/credits";
import { requestMessages } from "@/i18n/server";
import { type NextSearchParams, searchFrom } from "@/lib/listContext";
import { OG_BASE } from "@/lib/site";
import type { CatalogSong, ListResponse } from "@/lib/types";
import { ArchiveSongs } from "./ArchiveSongs";

type Period = "years" | "decades";
export type ReleaseProps = {
  params: Promise<{ year: string }>;
  searchParams: Promise<NextSearchParams>;
};

async function archive(period: Period, { params, searchParams }: ReleaseProps) {
  const { year: raw } = await params;
  const year = Number(raw);
  const single = period === "years";
  const query = searchFrom(await searchParams);
  const page = catalogPageNumber(query);
  if (
    !/^[1-9]\d{3}$/.test(raw) ||
    (!single && year % 10 !== 0) ||
    !page ||
    query.getAll("page").length > 1
  )
    notFound();
  const decades = await releaseDecades();
  const decade = decades.find((d) => d.start === Math.floor(year / 10) * 10);
  if (!decade) notFound();
  const count = single ? decade.years.find((item) => item.year === year)?.song_count : decade.total;
  if (!count || (page - 1) * PAGE_SIZE >= count) notFound();
  const base = `/${period}/${year}`;
  if (query.get("page") === "1") permanentRedirect(base);
  const t = await requestMessages();
  const heading = t.releaseHeading(year, single);
  const name = `${heading} – ${t.lyrics}`;
  const title = page > 1 ? t.pageTitle(name, page) : name;
  return { t, base, page, decade, year, single, count, heading, title };
}

export async function releaseMetadata(period: Period, props: ReleaseProps) {
  const { t, base, page, year, single, title, count } = await archive(period, props);
  const canonical = catalogPageHref(base, page);
  const intro = t.releaseDescription(year, single, count);
  const description = page > 1 ? t.pageDescription(intro, page) : intro;
  return {
    description,
    alternates: { canonical },
    openGraph: {
      ...OG_BASE,
      title,
      description,
      locale: t.locale === "el" ? "el_GR" : "en_US",
      type: "website",
      url: canonical,
    },
  };
}

export async function ReleaseArchive(period: Period, props: ReleaseProps) {
  const { t, base, page, decade, year, single, title, heading } = await archive(period, props);
  const query = toQuery({
    year_from: year,
    year_to: single ? year : year + 9,
    sort: "title",
    view: "card",
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const songs = await apiFetch<ListResponse<CatalogSong>>(`/api/v1/songs${query}`, guestRead());
  if (!songs.data.length) notFound();
  return (
    <Page width="content">
      <PageTitle name={title} />
      <a
        href={single ? `/decades/${decade.start}` : "/catalog#decades"}
        className={linkClasses("muted", "inline-flex items-center gap-2 py-2 text-sm")}
      >
        <ArrowLeft aria-hidden className="browse-arrow size-4" />
        {single ? t.decade(decade.start) : t.catalog}
      </a>
      <header className="mt-7 mb-6">
        <h1 lang={t.locale} className={cn(titleFace, "text-3xl sm:text-4xl")}>
          {heading}
        </h1>
        <p className="mt-2 text-fg-muted">{t.songCount(songs.meta.total)}</p>
      </header>
      <nav aria-label={t.releaseYears} className="mb-9 grid grid-cols-5 gap-1.5 sm:gap-2">
        {decade.years.map((item) => {
          const active = single && item.year === year;
          return (
            <a
              key={item.year}
              href={`/years/${item.year}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center rounded-control border py-1 text-sm tabular-nums sm:flex-row sm:gap-3",
                active
                  ? "border-transparent bg-accent-subtle text-fg-accent-subtle"
                  : "border-line hover:bg-subtle",
              )}
            >
              <span className="font-medium">{item.year}</span>
              <span className={cn("text-xs", !active && "text-fg-muted")}>
                <span className="sr-only">, </span>
                <span aria-hidden>{item.song_count}</span>
                <span className="sr-only">{t.songCount(item.song_count)}</span>
              </span>
            </a>
          );
        })}
      </nav>
      <ArchiveSongs
        t={t}
        songs={songs}
        page={page}
        base={base}
        order={t.alphabetical}
        subtitle={songByline}
        showYear={!single}
      />
    </Page>
  );
}
