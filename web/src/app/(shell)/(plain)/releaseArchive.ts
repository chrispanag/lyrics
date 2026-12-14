import { notFound, permanentRedirect } from "next/navigation";
import { catalogPageHref, catalogPageNumber, PAGE_SIZE } from "@/lib/browse";
import { type NextSearchParams, searchFrom } from "@/lib/listContext";
import { decadeHref, indexArchive, releaseDecades, yearHref } from "@/lib/releaseYears";
import { OG_BASE } from "@/lib/site";

export type Kind = "year" | "decade";
export type ArchiveProps = {
  params: Promise<{ year: string }>;
  searchParams: Promise<NextSearchParams>;
};

export async function archive(kind: Kind, { params, searchParams }: ArchiveProps) {
  const { year: raw } = await params;
  const start = Number(raw);
  const single = kind === "year";
  const query = searchFrom(await searchParams);
  const page = catalogPageNumber(query);
  if (
    !/^\d{4}$/.test(raw) ||
    (!single && start % 10 !== 0) ||
    !page ||
    query.getAll("page").length > 1
  )
    notFound();
  const decades = await releaseDecades();
  const decade = decades.find((d) => d.year === start - (start % 10));
  if (!decade) notFound();
  const year = single ? decade.years.find((y) => y.year === start) : undefined;
  if (single && !year) notFound();
  const total = (year ?? decade).song_count;
  if ((page - 1) * PAGE_SIZE >= total) notFound();
  const base = single ? yearHref(start) : decadeHref(start);
  if (query.get("page") === "1") permanentRedirect(base);
  const period = single ? `του ${start}` : `της δεκαετίας του ${start}`;
  const title = `Τραγούδια ${period} και στίχοι${page > 1 ? ` – Σελίδα ${page}` : ""}`;
  return { start, single, page, base, title, total, period, year, decade, decades };
}

export async function archiveMetadata(kind: Kind, props: ArchiveProps) {
  const { base, page, title, total, period, decade, year } = await archive(kind, props);
  const canonical = catalogPageHref(base, page);
  const description = `${page > 1 ? `Σελίδα ${page}. ` : ""}Ανακαλύψτε ${total} ${total === 1 ? "τραγούδι" : "τραγούδια"} ${period}. Βρείτε στίχους, δημιουργούς και ερμηνευτές.`;
  return {
    description,
    alternates: { canonical },
    robots: indexArchive(decade, year) ? undefined : { index: false, follow: true },
    openGraph: {
      ...OG_BASE,
      title,
      description,
      locale: "el_GR",
      type: "website" as const,
      url: canonical,
    },
  };
}
