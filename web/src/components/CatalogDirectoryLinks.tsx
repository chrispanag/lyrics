import { linkClasses } from "@/components/textStyles";
import { genrePageHref } from "@/lib/browse";
import type { Genre } from "@/lib/types";

/** Direct links to the same populated genres the sitemap advertises. */
export function CatalogDirectoryLinks({ genres }: { genres: Genre[] | undefined }) {
  return (
    <nav aria-label="Browse by artist or genre" className="flex flex-wrap gap-x-4 text-sm">
      <a className={linkClasses("accent", "py-2")} href="/people">
        Artists and writers
      </a>
      {genres?.map((genre) =>
        genre.slug && (genre.song_count ?? 0) > 0 ? (
          <a
            key={genre.id}
            className={linkClasses("muted", "py-2 break-words")}
            href={genrePageHref(genre.slug)}
          >
            {genre.name}
          </a>
        ) : null,
      )}
    </nav>
  );
}
