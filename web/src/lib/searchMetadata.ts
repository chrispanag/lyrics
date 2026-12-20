import { alternativeTitle } from "./alternativeTitle";
import { type CatalogView, catalogName } from "./browse";
import { groupCredits, songByline, songPerformers } from "./credits";
import type { Messages } from "@/i18n/messages";
import type { Genre, Person, Song } from "./types";

/** Shared by the document's PageTitle and the server's Open Graph tags. */
export function catalogPreview(
  view: CatalogView,
  named: {
    person?: Person | undefined;
    genre?: Genre | undefined;
    genreDescription?: string | undefined;
  },
  t: Messages,
) {
  const { page, subject, language } = view;
  const { person, genre } = named;
  if (!language) {
    if (subject === "catalog") return preview(t, page, t.homeTitle, t.homeDescription);
    if (subject === "person" && person) return artistPreview(t, person, page);
    if (subject === "genre" && genre) return genrePreview(t, genre, page, named.genreDescription);
  }
  const title = catalogName(view, named, t);
  return title
    ? preview(t, page, title, subject === "search" ? t.searchDescription(view.query) : undefined)
    : undefined;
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

function excerpt(text?: string) {
  const line = text?.trim().replace(/\s+/g, " ") ?? "";
  const chars = Array.from(line);
  if (chars.length <= 160) return line;
  const start = chars.slice(0, 159).join("");
  return `${start.replace(/\s+\S*$/, "")}…`;
}

function preview(t: Messages, page: number, title: string, description?: string) {
  return {
    title: page === 1 ? title : t.pageTitle(title, page),
    description: page === 1 || !description ? description : t.pageDescription(description, page),
    locale: t.locale === "el" ? "el_GR" : "en_US",
  };
}
export function artistPreview(t: Messages, person: Person, page: number) {
  return preview(
    t,
    page,
    t.personTitle(person.name),
    excerpt(person.bio) || t.personDescription(person.name, t.songCount(person.song_count ?? 0)),
  );
}
export function genrePreview(
  t: Messages,
  genre: Genre,
  page: number,
  description = genre.description,
) {
  return preview(
    t,
    page,
    t.genreTitle(genre.name),
    excerpt(description) || t.genreDescription(genre.name, t.songCount(genre.song_count ?? 0)),
  );
}
