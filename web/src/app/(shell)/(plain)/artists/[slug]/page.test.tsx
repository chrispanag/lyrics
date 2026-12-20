// @vitest-environment node
import { HttpResponse, http } from "msw";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, list, makePerson, makeRecording, makeSong, notFound } from "@/test/handlers";
import { server } from "@/test/server";
import ArtistPage, { generateMetadata } from "./page";

vi.mock("@/auth/useAuth", () => ({ useAuth: () => ({ user: null, loading: false }) }));

const slug = "mikis-theodorakis";
const person = makePerson({ slug, song_count: 42 });
const path = `${API}/api/v1/people/by-slug/${slug}`;
const props = (page?: string) => ({
  params: Promise.resolve({ slug }),
  searchParams: Promise.resolve({ page }),
});

describe("artist page", () => {
  beforeEach(() =>
    server.use(
      http.get(path, () => HttpResponse.json(person)),
      http.get(`${API}/api/v1/songs`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get("person")).toBe(person.id);
        expect(params.get("limit")).toBe("20");
        const song = makeSong({
          title: `Song at ${params.get("offset")}`,
          recordings: [
            makeRecording(),
            makeRecording({
              performers: [{ person_id: person.id, name: person.name, position: 0 }],
            }),
          ],
        });
        return HttpResponse.json(list([song], { total: 42 }));
      }),
    ),
  );
  it("shows all roles once and links directly to the lyrics", async () => {
    const html = renderToStaticMarkup(await ArtistPage(props()));
    expect(html).toContain(person.name);
    expect(html).toContain("42 τραγούδια");
    expect(html).toContain("Ερμηνευτής · Συνθέτης");
    expect(html).toContain('href="/songs/thalassa-platia"');
    expect(html).toContain(`href="/artists/${slug}?page=2"`);
    expect(html).not.toContain('rel="prev"');
  });
  it("shows a public profile without adding precision to dates", async () => {
    server.use(
      http.get(path, () =>
        HttpResponse.json({
          ...person,
          photo_updated_at: "2026-01-01",
          bio: "Artist biography",
          nicknames: ["First", "Second"],
          birth_date: "1900",
          death_date: "1980-03",
        }),
      ),
    );
    const html = renderToStaticMarkup(await ArtistPage(props()));
    expect(html).toContain("Artist biography");
    expect((await generateMetadata(props())).description).toBe("Artist biography");
    expect(html).toContain("First · Second");
    expect(html).toContain("Γέννηση 1900 · Θάνατος Μάρτιος 1980");
    expect(html).toContain("/photo?v=2026-01-01");
    expect(html).not.toContain("Επεξεργασία προφίλ");
  });
  it("keeps pages independently addressable", async () => {
    const metadata = await generateMetadata(props("2"));
    expect(metadata.alternates.canonical).toBe(`/artists/${slug}?page=2`);
    expect(metadata.openGraph.title).toContain("Σελίδα 2");
    const html = renderToStaticMarkup(await ArtistPage(props("2")));
    expect(html).toContain("Song at 20");
    expect(html).toContain(`href="/artists/${slug}"`);
    expect(renderToStaticMarkup(await ArtistPage(props("3")))).not.toContain('rel="next"');
    await expect(ArtistPage(props("1"))).rejects.toMatchObject({
      digest: expect.stringContaining(`/artists/${slug};308`),
    });
  });
  it.each(["0", "4", "1.5"])("rejects page %s", async (page) => {
    await expect(ArtistPage(props(page))).rejects.toThrow(/404/);
  });
  it("distinguishes missing artists from failed reads", async () => {
    server.use(http.get(path, () => notFound("Person not found.")));
    await expect(ArtistPage(props())).rejects.toThrow(/404/);
    server.use(http.get(path, () => HttpResponse.error()));
    await expect(ArtistPage(props())).rejects.toThrow(/fetch/i);
  });
});

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
