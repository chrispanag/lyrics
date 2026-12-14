import { alternativeTitle } from "./alternativeTitle";
import { type CatalogView, catalogName } from "./browse";
import { groupCredits, songByline, songPerformers } from "./credits";
import { SITE_NAME } from "./site";
import type { Genre, Person, Song } from "./types";

export const HOME_TITLE = "Στίχοι ελληνικών τραγουδιών";

/** Shared by the document's PageTitle and the server's Open Graph tags. */
export function catalogPreview(
  view: CatalogView,
  named: { person?: Person | undefined; genre?: Genre | undefined },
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
      return greek(
        page,
        `${genre.name} – Στίχοι τραγουδιών`,
        `${genre.name} – ${greekSongCount(genre.song_count)}. Αναζητήστε στίχους, δημιουργούς και ερμηνευτές σε αυτή την κατηγορία.`,
      );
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

function greekSongCount(count = 0) {
  return count === 1 ? "1 τραγούδι" : `${count} τραγούδια`;
}

/** Keep the title short. For songs without a performer, use a credited writer. */
export function songPreviewTitle(song: Song) {
  if (song.language !== "el") return song.title;
  const name = songPerformers(song)[0]?.name ?? groupCredits(song.credits)[0]?.[1][0]?.name;
  const title = name ? `${song.title} – ${name}` : song.title;
  return song.lyrics?.trim() ? `${title} | Στίχοι` : title;
}

export function songPreviewDescription(song: Song) {
  const alias = alternativeTitle(song);
  if (song.language !== "el") {
    const byline = songByline(song);
    const title = alias ? `“${song.title}”, also known as “${alias}”` : `“${song.title}”`;
    return `Lyrics to ${title}${byline ? ` — ${byline}` : ""}.`;
  }

  const alternate = alias ? ` Γνωστό και ως «${alias}».` : "";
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
  return `${lead} «${song.title}»${year}.${alternate}${names.length ? ` ${names.join(" · ")}.` : ""}`;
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
    `${person.name} – ${greekSongCount(person.song_count)}. Διαβάστε τους στίχους και δείτε τους συνθέτες, τους στιχουργούς και τους ερμηνευτές.`,
  );
}
