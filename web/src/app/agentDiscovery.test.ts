// @vitest-environment node
import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { API, makeSong } from "@/test/handlers";
import { server } from "@/test/server";
import { GET as catalog } from "./markdown/catalog/route";
import { GET as missing } from "./markdown/missing/route";
import { GET as openapi } from "./openapi.json/route";

describe("catalog discovery", () => {
  it("uses the current filters and escapes contributor titles in Markdown", async () => {
    let query = "";
    server.use(
      http.get(`${API}/api/v1/songs`, ({ request }) => {
        query = new URL(request.url).searchParams.get("q") ?? "";
        return HttpResponse.json({
          data: [makeSong({ title: "[Sea]\n<script>", slug: "sea" })],
          meta: { total: 1 },
        });
      }),
    );
    const response = await catalog(new Request("https://songfolio.live/?q=θάλασσα"));
    expect(query).toBe("θάλασσα");
    expect(response.headers.get("Vary")).toBe("Accept");
    expect(response.headers.get("Content-Type")).toContain("text/markdown");
    expect(await response.text()).toContain(
      "[\\[Sea\\] \\<script\\>](https://songfolio.live/songs/sea)",
    );
  });
  it("keeps a Markdown error a 404 and gives readers a way back", async () => {
    const response = missing();
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toContain("text/markdown");
    expect(await response.text()).toContain("](/developers)");
  });
  it("distinguishes anonymous reads from owner-only access", async () => {
    const { paths, components } = await openapi().json();
    expect(paths["/songs"].get.security).toEqual([]);
    expect(paths["/lists"].get.security).toEqual([{ bearerAuth: [] }]);
    expect(components.securitySchemes.bearerAuth.scheme).toBe("bearer");
    const ids = Object.values<{ get: { operationId: string } }>(paths).map(
      ({ get }) => get.operationId,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });
});
