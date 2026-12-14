import { cache } from "react";
import { apiFetch, guestRead } from "@/api/client";
import type { ListResponse } from "@/lib/types";

type Year = { year: number; song_count: number };
export type Decade = { start: number; total: number; years: Year[] };

export const releaseDecades = cache(async () => {
  const { data } = await apiFetch<ListResponse<Year>>("/api/v1/release-years", guestRead());
  const decades = new Map<number, Decade>();
  // The API returns populated years in chronological order.
  for (const row of data) {
    const start = Math.floor(row.year / 10) * 10;
    const decade = decades.get(start) ?? { start, total: 0, years: [] as Year[] };
    decade.total += row.song_count;
    decade.years.push(row);
    decades.set(start, decade);
  }
  return [...decades.values()];
});

// Keep the existing catalog and sitemap usable during a rolling API deployment.
export async function optionalDecades() {
  try {
    return await releaseDecades();
  } catch (error) {
    console.error("Could not load release years", error);
    return [];
  }
}
