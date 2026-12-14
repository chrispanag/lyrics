import type { Song } from "./types";

/** Keep distinct spellings (including Greeklish) without repeating the heading. */
export function alternativeTitle(song: Pick<Song, "title" | "alt_title">) {
  const alias = song.alt_title?.trim().replace(/\s+/g, " ");
  if (!alias) return undefined;
  const title = song.title.trim().replace(/\s+/g, " ");
  return alias.localeCompare(title, "el", { sensitivity: "base" }) === 0 ? undefined : alias;
}
