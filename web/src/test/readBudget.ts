import { HttpResponse, delay, http } from "msw";
import { vi } from "vitest";

import { READ_BUDGET_MS } from "@/api/client";

export function shortenReadBudget(): void {
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
    realTimeout(ms === READ_BUDGET_MS ? 20 : ms),
  );
}

export function hanging(url: string) {
  return http.get(url, async () => {
    await delay("infinite");
    return new HttpResponse(null, { status: 204 });
  });
}
