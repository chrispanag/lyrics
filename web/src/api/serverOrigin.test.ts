// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  ["production", undefined, "http://api"],
  ["production", "", "http://api"],
  ["production", "http://api:8080/", "http://api:8080"],
  ["development", undefined, "http://localhost:8080"],
] as const)("resolves server reads in %s with API_ORIGIN=%s", async (mode, origin, expected) => {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("API_ORIGIN", origin);
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
  const { apiUrl } = await import("./client");
  expect(apiUrl("/api/v1/songs")).toBe(`${expected}/api/v1/songs`);
});
