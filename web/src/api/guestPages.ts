import { apiFetch, guestRead, toQuery } from "@/api/client";
import type { ListResponse } from "@/lib/types";

const PAGE = 100;

export async function guestPages<T>(
  path: string,
  filters: Record<string, string> = {},
): Promise<T[]> {
  const page = (offset: number) =>
    apiFetch<ListResponse<T>>(
      `${path}${toQuery({ ...filters, limit: PAGE, offset })}`,
      guestRead(),
    );

  const first = await page(0);
  const entries = first.data;
  const total = first.meta.total;
  for (let offset = PAGE; offset < total; offset += 2 * PAGE) {
    const batch = [page(offset)];
    if (offset + PAGE < total) batch.push(page(offset + PAGE));
    for (const { data } of await Promise.all(batch)) entries.push(...data);
  }
  return entries;
}
