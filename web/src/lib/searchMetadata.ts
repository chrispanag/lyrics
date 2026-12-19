import { alternativeTitle } from "./alternativeTitle";
import { type CatalogView, catalogName } from "./browse";
import { groupCredits, songByline, songPerformers } from "./credits";
import { SITE_NAME } from "./site";
import type { Genre, Person, Song } from "./types";

export const HOME_TITLE = "Στίχοι ελληνικών τραγουδιών";

/** Shared by the document's PageTitle and the server's Open Graph tags. */
export function catalogPreview(
  view: CatalogView,
  named: {
    person?: Person | undefined;
    genre?: Genre | undefined;
    genreDescription?: string | undefined;
  },
) {
  const { person, genre } = named;
  const { page, subject, language } = view;
  // Search and combined filters stay in the language of the controls.
  if (!language) {
    if (subject === "catalog") {
      return greek(
        page,
        HOME_TITLE,
        "Βρείτε στίχους ελληνικών τραγουδιών με βάση τον τίτλο, τον καλλιτέχνη ή μια φράση. Ανακαλύψτε τραγούδια ανά μουσικό είδος.",
      );
    }
    if (subject === "person" && person) {
      return artistPreview(person, page);
    }
    if (subject === "genre" && genre) {
      return genrePreview(genre, page, named.genreDescription);
    }
  }

  const title = catalogName(view, named);
  if (!title) return undefined;
  return {
    title: page === 1 ? title : `${title} – Page ${page}`,
    locale: undefined,
    description:
      subject === "search"
        ? `Songs matching “${view.query}” in the ${SITE_NAME} catalog.`
        : undefined,
  };
}

function excerpt(text?: string) {
  const line = text?.trim().replace(/\s+/g, " ") ?? "";
  const chars = Array.from(line);
  if (chars.length <= 160) return line;
  const start = chars.slice(0, 159).join("");
  return `${start.replace(/\s+\S*$/, "")}…`;
}

function greekSongCount(count = 0) {
  return count === 1 ? "1 τραγούδι" : `${count} τραγούδια`;
}

// Editorial budget before the site name. Keep the primary title and credits intact.
const TITLE_WITH_ALIAS_LIMIT = 65;

export function songPreviewTitle(song: Song) {
  const greek = song.language === "el";
  const name = greek
    ? (songPerformers(song)[0]?.name ?? groupCredits(song.credits)[0]?.[1][0]?.name)
    : undefined;
  const suffix = `${name ? ` – ${name}` : ""}${greek && song.lyrics?.trim() ? " | Στίχοι" : ""}`;
  const alt = alternativeTitle(song);
  if (alt) {
    const expanded = `${song.title} (${alt})${suffix}`;
    if (expanded.length <= TITLE_WITH_ALIAS_LIMIT) return expanded;
  }
  return song.title + suffix;
}

export function songPreviewDescription(song: Song) {
  const alt = alternativeTitle(song);
  if (song.language !== "el") {
    const byline = songByline(song);
    const title = alt ? `“${song.title}” (also known as “${alt}”)` : `“${song.title}”`;
    return `Lyrics to ${title}${byline ? ` — ${byline}` : ""}.`;
  }

  const year = song.release_year ? ` (${song.release_year})` : "";
  const lead = song.lyrics?.trim() ? "Στίχοι για το τραγούδι" : "Πληροφορίες για το τραγούδι";
  // One line per person, even when the performer also wrote the song.
  const credits = new Map<string, string[]>();
  function add(name: string, role: string) {
    const labels = credits.get(name) ?? [];
    labels.push(role);
    credits.set(name, labels);
  }
  for (const { name } of songPerformers(song)) add(name, "ερμηνεία");
  const roles = { composer: "μουσική", lyricist: "στίχοι" };
  for (const [role, people] of groupCredits(song.credits)) {
    for (const { name } of people) add(name, roles[role]);
  }
  const names = Array.from(credits, ([name, labels]) => `${name} (${labels.join(", ")})`);
  const title = alt ? `«${song.title}» ή «${alt}»` : `«${song.title}»`;
  return `${lead} ${title}${year}.${names.length ? ` ${names.join(" · ")}.` : ""}`;
}

function greek(page: number, title: string, description: string) {
  return {
    title: page === 1 ? title : `${title} – Σελίδα ${page}`,
    description: page === 1 ? description : `Σελίδα ${page}. ${description}`,
    locale: "el_GR",
  };
}

export function artistPreview(person: Person, page: number) {
  return greek(
    page,
    `${person.name} – Τραγούδια και στίχοι`,
    excerpt(person.bio) ||
      `${person.name} – ${greekSongCount(person.song_count)}. Διαβάστε τους στίχους και δείτε τους συνθέτες, τους στιχουργούς και τους ερμηνευτές.`,
  );
}

export function genrePreview(genre: Genre, page: number, description = genre.description) {
  return greek(
    page,
    `${genre.name} – Στίχοι τραγουδιών`,
    excerpt(description) ||
      `${genre.name} – ${greekSongCount(genre.song_count)}. Αναζητήστε στίχους, δημιουργούς και ερμηνευτές σε αυτή την κατηγορία.`,
  );
}
