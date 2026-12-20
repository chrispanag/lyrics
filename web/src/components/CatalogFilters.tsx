import { useCommon } from "@/i18n/common";
import { Button, Chip, Field, Select } from "./ui";
import { sectionLabel } from "./textStyles";
import type { CatalogView } from "@/lib/browse";
import type { Genre } from "@/lib/types";
import { cn } from "@/lib/cn";

export default function CatalogFilters({
  view,
  genres,
  setParam,
  clear,
  close,
}: {
  view: CatalogView;
  genres: Genre[] | undefined;
  setParam: (name: string, value: string | null) => void;
  clear: () => void;
  close: () => void;
}) {
  const t = useCommon();
  const { genreSlug, language, activeSort, query } = view;
  return (
    <div className="space-y-5">
      <div>
        <h3 className={cn(sectionLabel, "mb-2")}>{t.genre}</h3>
        <div className="flex flex-wrap gap-2">
          {genres?.map((genre) => (
            <Chip
              key={genre.id}
              active={genre.slug === genreSlug}
              onClick={() => setParam("genre_slug", genre.slug === genreSlug ? null : genre.slug)}
            >
              {genre.name}
              {genre.song_count !== undefined && (
                <span className="opacity-60">{genre.song_count}</span>
              )}
            </Chip>
          ))}
          {genres?.length === 0 && <p className="text-sm text-fg-muted">{t.noGenres}</p>}
        </div>
      </div>

      <Field label={t.language} htmlFor="filter-language">
        <Select
          id="filter-language"
          className="w-full"
          value={language}
          onChange={(event) => setParam("language", event.target.value || null)}
        >
          <option value="">{t.anyLanguage}</option>
          <option value="el">{t.greek}</option>
          <option value="en">{t.english}</option>
        </Select>
      </Field>

      <Field label={t.sortBy} htmlFor="filter-sort">
        <Select
          id="filter-sort"
          className="w-full"
          value={activeSort}
          onChange={(event) => setParam("sort", event.target.value || null)}
        >
          {query ? <option value="relevance">{t.relevance}</option> : null}
          <option value="popularity">{t.popular}</option>
          <option value="title">{t.alphabetic}</option>
          <option value="newest">{t.newest}</option>
          <option value="oldest">{t.oldest}</option>
        </Select>
      </Field>

      <div className="flex gap-2 pt-2">
        <Button variant="secondary" className="flex-1" onClick={clear}>
          {t.clearAll}
        </Button>
        <Button className="flex-1" onClick={close}>
          {t.showResults}
        </Button>
      </div>
    </div>
  );
}
