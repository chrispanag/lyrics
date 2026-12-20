// @vitest-environment node
import { HttpResponse, http } from "msw";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { deferred } from "@/test/deferred";
import { API, list, makeGenre, makePerson, makeSong } from "@/test/handlers";
import { server } from "@/test/server";
import GenrePage, { generateMetadata } from "./page";

vi.mock("@/auth/useAuth", () => ({ useAuth: () => ({ user: null, loading: false }) }));

const props = (page?: string | string[], slug = "rempetiko") => ({
  params: Promise.resolve({ slug }),
  searchParams: Promise.resolve({ page }),
});
beforeEach(() =>
  server.use(
    http.get(`${API}/api/v1/genres`, () =>
      HttpResponse.json(
        list([makeGenre({ song_count: 42 }), makeGenre({ slug: "empty", song_count: 0 })]),
      ),
    ),
    http.get(`${API}/api/v1/genres/:id/description`, () =>
      HttpResponse.json({ description: "Στα ρεμπέτικα" }),
    ),
    http.get(`${API}/api/v1/genres/rempetiko/artists`, () =>
      HttpResponse.json(list([makePerson({ slug: "artist", song_count: 9 })])),
    ),
    http.get(`${API}/api/v1/songs`, ({ request }) => {
      const q = new URL(request.url).searchParams;
      expect(q.get("genre_slug")).toBe("rempetiko");
      expect(q.get("view")).toBe("card");
      expect(q.get("sort")).toBe("newest");
      expect(q.get("limit")).toBe("20");
      return HttpResponse.json(
        list(
          [
            {
              id: "s1",
              slug: "thalassa-platia",
              title: `Song at ${q.get("offset")}`,
              language: "el",
              release_year: 1964,
              byline: "Compact byline",
              genres: [],
            },
          ],
          { total: 42 },
        ),
      );
    }),
  ),
);
it("renders an introduction, artist links and paginated lyrics links", async () => {
  const html = renderToStaticMarkup(await GenrePage(props()));
  expect((await generateMetadata(props())).description).toBe("Στα ρεμπέτικα");
  for (const part of [
    "Στα ρεμπέτικα",
    "42 τραγούδια",
    "Compact byline",
    "9 τραγούδια",
    "/artists/artist",
    "/songs/thalassa-platia",
    "/genres/rempetiko?page=2",
    "Song at 0",
  ])
    expect(html).toContain(part);
});
it("keeps later pages focused on songs and canonical to themselves", async () => {
  const html = renderToStaticMarkup(await GenrePage(props("2")));
  expect(html).toContain("Song at 20");
  expect(html).not.toContain("Καλλιτέχνες και δημιουργοί");
  expect(html).toContain('href="/genres/rempetiko"');
  expect(html).toContain('href="/genres/rempetiko?page=3"');
  const meta = await generateMetadata(props("2"));
  expect(meta.alternates.canonical).toBe("/genres/rempetiko?page=2");
  expect(meta.openGraph.title).toContain("Σελίδα 2");
});
it("redirects explicit page one and rejects missing and invalid pages", async () => {
  await expect(GenrePage(props("1"))).rejects.toMatchObject({
    digest: expect.stringContaining("/genres/rempetiko;308"),
  });
  for (const input of [
    props("4"),
    props("0"),
    props(["2", "2"]),
    props(undefined, "empty"),
    props(undefined, "unknown"),
    props(undefined, "bad slug"),
  ])
    await expect(GenrePage(input)).rejects.toThrow(/404/);
});
it("does not mistake a service outage for a missing genre", async () => {
  server.use(http.get(`${API}/api/v1/genres`, () => HttpResponse.error()));
  await expect(GenrePage(props())).rejects.toThrow(/fetch/i);
});

it("skips the introduction on redirects and invalid pages", async () => {
  const read = vi.fn(() => HttpResponse.json({ description: "Text" }));
  server.use(http.get(`${API}/api/v1/genres/:id/description`, read));
  await expect(GenrePage(props("1"))).rejects.toThrow(/REDIRECT/);
  await expect(GenrePage(props("4"))).rejects.toThrow(/404/);
  expect(read).not.toHaveBeenCalled();
});

it("starts songs and artists without waiting for the optional introduction", async () => {
  const [intro, release] = deferred();
  const songs = vi.fn(() => HttpResponse.json(list([makeSong({ title: "Old recording" })])));
  const artists = vi.fn(() => HttpResponse.json(list([])));
  server.use(
    http.get(`${API}/api/v1/songs`, songs),
    http.get(`${API}/api/v1/genres/rempetiko/artists`, artists),
    http.get(`${API}/api/v1/genres/:id/description`, async () => {
      await intro;
      return HttpResponse.error();
    }),
  );
  const pending = GenrePage(props());
  try {
    await vi.waitFor(() => {
      expect(songs).toHaveBeenCalledOnce();
      expect(artists).toHaveBeenCalledOnce();
    });
  } finally {
    release();
  }
  expect(renderToStaticMarkup(await pending)).toContain("Old recording");
});

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
