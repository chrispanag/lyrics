// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { extractVideoId } from "@/lib/youtube";
import { makeSong } from "@/test/handlers";

const cases: [string, string][] = JSON.parse(readFileSync("../contracts/youtube.json", "utf8"));

it.each(cases)("agrees with the API and importer on %s", (raw, expected) => {
  expect(extractVideoId(raw) ?? "").toBe(expected);
});

it("keeps the MSW song fixture compatible with the public song contract", () => {
  const spec = JSON.parse(readFileSync("../contracts/openapi.json", "utf8"));
  const song = makeSong();
  const required: string[] = spec.components.schemas.Song.required;
  expect(required.length).toBeGreaterThan(0);
  for (const field of required) {
    expect(song).toHaveProperty(field, expect.any(String));
  }
});
