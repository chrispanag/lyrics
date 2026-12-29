import type { Credit, CreditRole, RecordingPerformer, Song, SongPreview } from "./types";

export const CREDIT_DISPLAY_ORDER: CreditRole[] = ["composer", "lyricist"];

const CREDIT_PRIORITY: Record<CreditRole, number> = Object.fromEntries(
  CREDIT_DISPLAY_ORDER.map((role, index) => [role, index]),
) as Record<CreditRole, number>;

export const CREDIT_DISPLAY_LABELS: Record<CreditRole, "music" | "lyrics"> = {
  composer: "music",
  lyricist: "lyrics",
};

export const CREDIT_PICKER_LABELS: Record<CreditRole, "composer" | "lyricist"> = {
  composer: "composer",
  lyricist: "lyricist",
};

export function songPerformers(song: Pick<Song, "recordings">): RecordingPerformer[] {
  return song.recordings[0]?.performers ?? [];
}

export function songByline(song: Pick<Song, "credits" | "recordings"> | SongPreview): string {
  if ("byline" in song) return song.byline;
  const performers = songPerformers(song).map((performer) => performer.name);

  const credited = [...song.credits]
    .sort((a, b) => CREDIT_PRIORITY[a.role] - CREDIT_PRIORITY[b.role] || a.position - b.position)
    .map((credit) => credit.name);

  return [...new Set([...performers, ...credited])].join(" · ");
}

export function groupCredits(credits: Credit[]): [CreditRole, Credit[]][] {
  return CREDIT_DISPLAY_ORDER.map(
    (role) =>
      [
        role,
        credits.filter((credit) => credit.role === role).sort((a, b) => a.position - b.position),
      ] as [CreditRole, Credit[]],
  ).filter(([, matching]) => matching.length > 0);
}
