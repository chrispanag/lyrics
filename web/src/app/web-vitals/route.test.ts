// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";
import { sampleDocument } from "./sample";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const metric = { page: "song", name: "LCP", value: 345.7 };
function report(data: unknown, site = "same-origin") {
  const body = JSON.stringify(data);
  return POST(
    new Request("http://localhost/web-vitals", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": site,
        "content-length": String(Buffer.byteLength(body)),
      },
    }),
  );
}

it.each([undefined, "0", "-1", "1.01", "invalid"])(
  "disables reporting for a rate of %s",
  async (rate) => {
    vi.stubEnv("WEB_VITALS_SAMPLE_RATE", rate);
    expect(sampleDocument()).toBe(false);
    expect((await report(metric)).status).toBe(404);
  },
);

it("samples per document and logs only allowed measurement fields", async () => {
  vi.stubEnv("WEB_VITALS_SAMPLE_RATE", "0.1");
  vi.spyOn(Math, "random").mockReturnValueOnce(0.09).mockReturnValueOnce(0.2);
  expect(sampleDocument()).toBe(true);
  expect(sampleDocument()).toBe(false);
  const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  expect((await report({ ...metric, url: "/songs/private" })).status).toBe(204);
  expect(write).toHaveBeenCalledExactlyOnceWith(
    `${JSON.stringify({ event: "web_vital", ...metric })}\n`,
  );
});

it("rejects foreign, oversized and invalid reports", async () => {
  vi.stubEnv("WEB_VITALS_SAMPLE_RATE", "1");
  expect((await report(metric, "cross-site")).status).toBe(400);
  for (const data of [
    null,
    { ...metric, extra: "x".repeat(256) },
    { ...metric, page: "/songs/test" },
    { ...metric, name: "unknown" },
    { ...metric, value: -1 },
    { ...metric, value: "1" },
  ]) {
    expect((await report(data)).status).toBe(400);
  }
});
