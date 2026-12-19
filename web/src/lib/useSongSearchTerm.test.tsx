import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSongSearchTerm } from "./useSongSearchTerm";

afterEach(() => vi.useRealTimers());

function search() {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const hook = renderHook((q: string) => useSongSearchTerm(q, ["songs", q, "newest"]), {
    initialProps: "",
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { client, ...hook };
}

it.each([
  ["θα", 250],
  ["πολη", 150],
  ["θαλασσα", 115],
] as const)("waits for a stable %s before searching", (query, delay) => {
  const { result, rerender } = search();
  rerender(query);
  act(() => {
    vi.advanceTimersByTime(delay - 1);
  });
  expect(result.current).toBe("");
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(result.current).toBe(query);
  rerender("");
  expect(result.current).toBe("");
});

it("skips the wait only for an exact, non-invalidated hit and cancels earlier drafts", async () => {
  const { client, result, rerender } = search();
  client.setQueryData(["songs", "πολη", "newest"], []);
  client.setQueryData(["songs", "θαλασσα", "oldest"], []);
  client.setQueryData(["songs", "μου", "newest"], []);
  await client.invalidateQueries({ queryKey: ["songs", "μου"] });
  rerender("θαλασσα");
  expect(result.current).toBe("");
  rerender("μου");
  expect(result.current).toBe("");
  rerender("πολη");
  expect(result.current).toBe("πολη");
  act(() => {
    vi.advanceTimersByTime(300);
  });
  expect(result.current).toBe("πολη");
});
