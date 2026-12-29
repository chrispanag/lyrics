import type { CommonMessages } from "@/i18n/common.en";
import type { Genre, Person, SongFilters } from "@/lib/types";

export const FILTER_KEYS = [
  "person",
  "genre_slug",
  "language",
] as const satisfies readonly (keyof SongFilters)[];

const CATALOG_KEYS = ["q", ...FILTER_KEYS, "sort", "page"] as const;

export function catalogQuery(params: SearchReader): string {
  const query = new URLSearchParams();
  for (const key of CATALOG_KEYS) {
    const value = key === "q" ? params.get(key)?.trim() : params.get(key);
    if (value) query.set(key, value);
  }
  return query.toString();
}

export function browseHref(filters: Pick<SongFilters, "q" | "person" | "genre_slug">): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }

  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export function personPageHref(personId: string, slug?: string): string {
  if (slug) return `/artists/${encodeURIComponent(slug)}`;
  return browseHref({ person: personId });
}

export function genrePageHref(slug: string): string {
  return `/genres/${encodeURIComponent(slug)}`;
}

export const PAGE_SIZE = 20;

export function catalogPageNumber(params: SearchReader): number | null {
  const raw = params.get("page");
  if (raw === null) return 1;
  const page = Number(raw);
  return /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(page * PAGE_SIZE) ? page : null;
}

export function catalogPageHref(base: string, page: number): string {
  return page === 1 ? base : `${base}${base.includes("?") ? "&" : "?"}page=${page}`;
}

const SORTS = ["relevance", "title", "newest", "oldest", "popularity"] as const;

interface SearchReader {
  get(key: string): string | null;
}

export type CatalogSubject = "search" | "person" | "genre" | "mixed" | "catalog";

export interface CatalogView {
  page: number;
  subject: CatalogSubject;
  query: string;
  genreSlug: string;
  language: string;
  personId: string;
  activeSort: NonNullable<SongFilters["sort"]>;
  filters: SongFilters;
}

export function isCatalogHome(view: CatalogView) {
  return view.subject === "catalog" && !view.language && view.page === 1;
}

export function catalogView(params: SearchReader): CatalogView {
  const page = catalogPageNumber(params) ?? 1;
  const query = params.get("q")?.trim() ?? "";
  const genreSlug = params.get("genre_slug") ?? "";
  const language = params.get("language") ?? "";
  const personId = params.get("person") ?? "";

  const sortParam = params.get("sort") ?? "";
  const sort = (SORTS as readonly string[]).includes(sortParam)
    ? (sortParam as CatalogView["activeSort"])
    : undefined;
  const requested = sort === "relevance" && !query ? undefined : sort;
  const activeSort = requested ?? (query ? "relevance" : "newest");

  return {
    page,
    subject: query
      ? "search"
      : personId && genreSlug
        ? "mixed"
        : personId
          ? "person"
          : genreSlug
            ? "genre"
            : "catalog",
    query,
    genreSlug,
    language,
    personId,
    activeSort,
    filters: {
      q: query || undefined,
      person: personId || undefined,
      genre_slug: genreSlug || undefined,
      language: language || undefined,
      sort: activeSort,
      limit: PAGE_SIZE,
      ...(page > 1 ? { offset: (page - 1) * PAGE_SIZE } : {}),
    },
  };
}

export function viewGenre(view: CatalogView, genres: Genre[] | undefined): Genre | undefined {
  return view.genreSlug ? genres?.find((genre) => genre.slug === view.genreSlug) : undefined;
}

export function catalogName(
  view: CatalogView,
  named: { person?: Person | undefined; genre?: Genre | undefined },
  t: CommonMessages,
): string | undefined {
  switch (view.subject) {
    case "search":
      return t.searchTitle(view.query);
    case "person":
      return named.person ? t.songsBy(named.person.name) : undefined;
    case "genre":
      return named.genre ? t.genreSongs(named.genre.name) : undefined;
    default:
      return undefined;
  }
}

export function catalogTitle(
  view: CatalogView,
  named: { person?: Person | undefined; genre?: Genre | undefined },
  t: CommonMessages,
) {
  if (!view.language) {
    if (view.subject === "catalog") return t.homeTitle;
    if (view.subject === "person" && named.person) return t.personTitle(named.person.name);
    if (view.subject === "genre" && named.genre) return t.genreTitle(named.genre.name);
  }
  return catalogName(view, named, t);
}
