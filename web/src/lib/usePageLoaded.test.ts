import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { usePageLoaded, useWarmModule } from "./usePageLoaded";

afterEach(() => vi.useRealTimers());

it("waits through the load event and warms without any input", async () => {
  vi.useFakeTimers();
  vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
  const load = vi.fn().mockResolvedValue({});
  const { rerender } = renderHook(() => useWarmModule(load, usePageLoaded()));
  await act(() => vi.runAllTimersAsync());
  expect(load).not.toHaveBeenCalled();
  act(() => {
    window.dispatchEvent(new Event("load"));
  });
  expect(load).not.toHaveBeenCalled();
  await act(() => vi.runAllTimersAsync());
  rerender();
  expect(load).toHaveBeenCalledTimes(1);
});

it.each(["interactive", "complete"] as const)("cancels work on unmount at %s", async (state) => {
  vi.useFakeTimers();
  vi.spyOn(document, "readyState", "get").mockReturnValue(state);
  const load = vi.fn();
  const { unmount } = renderHook(() => useWarmModule(load, usePageLoaded()));
  unmount();
  window.dispatchEvent(new Event("load"));
  await act(() => vi.runAllTimersAsync());
  expect(load).not.toHaveBeenCalled();
});

it("warms after a late mount and lets a later visit retry a failed import", async () => {
  vi.useFakeTimers();
  vi.spyOn(document, "readyState", "get").mockReturnValue("complete");
  const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({});
  const { rerender } = renderHook(
    (eligible) => {
      const loaded = usePageLoaded();
      useWarmModule(load, loaded && eligible);
    },
    { initialProps: true },
  );
  await act(() => vi.runAllTimersAsync());
  expect(load).toHaveBeenCalledTimes(1);
  rerender(false);
  rerender(true);
  expect(load).toHaveBeenCalledTimes(2);
});
