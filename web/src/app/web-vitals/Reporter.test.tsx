import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Reporter from "./Reporter";

vi.mock("next/web-vitals", () => ({
  useReportWebVitals: (report: (data: object) => void) =>
    report({ name: "CLS", value: 0, id: "unique", entries: [{ text: "private" }] }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

it.each([
  ["/?q=private", "catalog"],
  ["/songs/example?list=private", "song"],
  ["/songs/new", "other"],
  ["/profile", "other"],
])("sends a coarse route and a measurement without identifiers for %s", (path, page) => {
  history.replaceState(null, "", path);
  const post = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", post);
  render(<Reporter />);
  expect(post).toHaveBeenCalledExactlyOnceWith("/web-vitals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    body: JSON.stringify({ page, name: "CLS", value: 0 }),
  });
});
