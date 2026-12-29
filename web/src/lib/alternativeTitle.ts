import type { Song } from "./types";

export function titleKey(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ς/g, "σ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function alternativeTitle(song: Pick<Song, "alt_title" | "title">) {
  const alt = song.alt_title?.trim().replace(/\s+/g, " ");
  if (!alt) return undefined;
  const key = titleKey(alt);
  return key && key !== titleKey(song.title) ? alt : undefined;
}
