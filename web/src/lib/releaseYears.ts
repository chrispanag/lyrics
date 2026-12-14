import { cache } from "react";
import { apiFetch, guestRead } from "@/api/client";
import type { ListResponse } from "./types";

export type ReleaseYear = { year: number; song_count: number };
export type Decade = ReleaseYear & { years: ReleaseYear[] };
export const decadeHref = (year: number) => `/decades/${year}`;
export const yearHref = (year: number) => `/years/${year}`;

// Keep sparse archives available to readers. A single populated year would
// duplicate its entire decade, so only the decade is eligible in that case.
export function indexArchive(decade: Decade, year?: ReleaseYear) {
  return year ? decade.years.length > 1 && year.song_count >= 5 : decade.song_count >= 5;
}

export const releaseDecades = cache(async () => {
  const { data } = await apiFetch<ListResponse<ReleaseYear>>("/api/v1/release-years", guestRead());
  const decades = new Map<number, Decade>();
  for (const row of data) {
    const start = row.year - (row.year % 10);
    const decade: Decade = decades.get(start) ?? { year: start, song_count: 0, years: [] };
    decade.years.push(row);
    decade.song_count += row.song_count;
    decades.set(start, decade);
  }
  return Array.from(decades.values());
});
