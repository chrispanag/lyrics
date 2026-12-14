// @vitest-environment node
import type { DehydratedState } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BottomBar } from "@/components/BottomBar";
import { keys } from "@/api/hooks";
import { RouteParams } from "@/lib/navigation";
import { TestProviders } from "@/test/TestProviders";
import {
  API,
  apiError,
  makeRecording,
  makeSong,
  makeUnaddressedSong,
  songByRef,
} from "@/test/handlers";
import { hanging, shortenReadBudget } from "@/test/readBudget";
import { server } from "@/test/server";
import { handover, structuredData } from "@/test/serverTree";

/*
 * Pins the route's wiring (the 308, the absent title, the JSON-LD, the song
 * handed to the page); the helpers have their own specs. The async component
 * is called and its tree inspected, then rendered to a string the way the
 * server sends it. Under Node: this module is server code.
 */

const UUID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
const SLUG = "thalassa-platia";

/** What `permanentRedirect` throws, so a spec can see where it was sent. */
class Redirected extends Error {
  readonly location: string;

  constructor(location: string) {
    super(`redirected to ${location}`);
    this.location = location;
  }
}

/** What `notFound` throws. */
class NotFound extends Error {}

vi.mock("next/navigation", () => ({
  // The real ones throw too, which is what stops the render.
  permanentRedirect: (location: string) => {
    throw new Redirected(location);
  },
  notFound: () => {
    throw new NotFound();
  },
}));

const { default: SongPage, generateMetadata } = await import("./page");
const { SongDetailPage } = await import("@/routes/SongDetailPage");
const { default: SongNotFound } = await import("./not-found");

/** Answers the song at both of its addresses, and 404s anything else. */
function servingSong(song = makeSong({ id: UUID, slug: SLUG })) {
  return songByRef(song);
}

const props = (id: string, search: Record<string, string | string[]> = {}) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve(search),
});

beforeEach(() => server.use(servingSong()));

describe("a song's server-rendered document", () => {
  it("describes the song without ever naming a title", async () => {
    const metadata = await generateMetadata(props(SLUG));

    // A metadata title would win `document.title` and never change again.
    expect(metadata).not.toHaveProperty("title");
    expect(metadata.openGraph?.title).toBe("Θάλασσα Πλατιά – Μίκης Θεοδωράκης | Στίχοι");
    expect(metadata.openGraph?.locale).toBe("el_GR");
    expect(metadata.description).toBe(
      "Στίχοι για το τραγούδι «Θάλασσα Πλατιά» (1964). Μίκης Θεοδωράκης (μουσική).",
    );
    expect(metadata.openGraph?.description).toBe(metadata.description);
    expect(metadata.alternates?.canonical).toBe(`/songs/${SLUG}`);
    // A route's openGraph replaces the layout's, so these must be restated.
    expect(metadata.openGraph).toMatchObject({ siteName: "Songfolio" });
    expect(metadata.openGraph?.images).toBeDefined();
  });

  it("publishes the alternative name without changing the address or heading", async () => {
    server.use(servingSong(makeSong({ alt_title: "  Thalassa   Platia  " })));
    const metadata = await generateMetadata(props(SLUG));
    const title = "Θάλασσα Πλατιά (Thalassa Platia) – Μίκης Θεοδωράκης | Στίχοι";
    expect(metadata.openGraph?.title).toBe(title);
    expect(metadata.description).toContain("«Θάλασσα Πλατιά» ή «Thalassa Platia» (1964)");
    expect(metadata.openGraph?.description).toBe(metadata.description);
    expect(metadata.alternates?.canonical).toBe(`/songs/${SLUG}`);
    const tree = await SongPage(props(SLUG));
    expect(structuredData(tree)).toContain('"alternateName":"Thalassa Platia"');
    const html = renderToString(
      <TestProviders route={`/songs/${SLUG}`}>
        <RouteParams params={{ id: SLUG }}>{tree}</RouteParams>
      </TestProviders>,
    );
    expect(html).toContain(`<title>${title} — Songfolio</title>`);
    expect(html).toMatch(/<h1[^>]*>Θάλασσα Πλατιά<\/h1>/);
  });

  it("keeps a longer alias in the description and composition without losing artist credits", async () => {
    const alt = "Μια άλλη ονομασία με πολλές λέξεις";
    server.use(servingSong(makeSong({ alt_title: alt })));
    const meta = await generateMetadata(props(SLUG));
    expect(meta.openGraph?.title).toBe("Θάλασσα Πλατιά – Μίκης Θεοδωράκης | Στίχοι");
    expect(meta.description).toContain(alt);
    expect(structuredData(await SongPage(props(SLUG)))).toContain(alt);
  });

  it.each([" ", " ΘΑΛΑΣΣΑ   ΠΛΑΤΙΑ! ", "..."])(
    "ignores an empty or redundant alias %s",
    async (alt_title) => {
      server.use(servingSong(makeSong({ alt_title })));
      const meta = await generateMetadata(props(SLUG));
      expect(meta.openGraph?.title).toBe("Θάλασσα Πλατιά – Μίκης Θεοδωράκης | Στίχοι");
      expect(meta.description).not.toContain(" ή ");
      expect(structuredData(await SongPage(props(SLUG)))).not.toContain("alternateName");
    },
  );

  it("uses English wording for English titles", async () => {
    server.use(
      servingSong(makeSong({ title: "Sea", language: "en", alt_title: "The Sea", credits: [] })),
    );
    const meta = await generateMetadata(props(SLUG));
    expect(meta.openGraph?.title).toBe("Sea (The Sea)");
    expect(meta.description).toBe("Lyrics to “Sea” (also known as “The Sea”).");
  });

  it("leads with the first recording and groups a person's roles", async () => {
    server.use(
      servingSong(
        makeSong({
          recordings: [makeRecording()],
          credits: [
            { person_id: "person-2", name: "Γιώργος Νταλάρας", role: "lyricist", position: 0 },
          ],
        }),
      ),
    );
    const metadata = await generateMetadata(props(SLUG));
    expect(metadata.openGraph?.title).toBe("Θάλασσα Πλατιά – Γιώργος Νταλάρας | Στίχοι");
    expect(metadata.description).toContain("Γιώργος Νταλάρας (ερμηνεία, στίχοι)");
  });

  it("omits missing credits, year and lyrics", async () => {
    server.use(servingSong(makeSong({ credits: [], release_year: null, lyrics: " " })));
    const metadata = await generateMetadata(props(SLUG));
    expect(metadata.openGraph?.title).toBe("Θάλασσα Πλατιά");
    expect(metadata.description).toBe("Πληροφορίες για το τραγούδι «Θάλασσα Πλατιά».");
  });

  it("keeps English metadata on English songs", async () => {
    server.use(servingSong(makeSong({ language: "en", title: "Yesterday", credits: [] })));
    const metadata = await generateMetadata(props(SLUG));
    expect(metadata.openGraph?.title).toBe("Yesterday");
    expect(metadata.description).toBe("Lyrics to “Yesterday”.");
    expect(metadata.openGraph?.locale).toBeUndefined();
  });

  it("points an agent at the song's JSON under its slug, whichever address was asked", async () => {
    // Asked by id: the alternate still names the slug, like the canonical.
    const metadata = await generateMetadata(props(UUID));

    expect(metadata.alternates?.types).toEqual({
      "application/json": `/api/v1/songs/${SLUG}`,
    });
  });

  it("carries the structured description of the song it is serving", async () => {
    const body = structuredData(await SongPage(props(SLUG)));

    expect(body).toContain('"@type":"MusicComposition"');
    // jsonLd.test.ts pins the escaping; this pins that the page uses it.
    expect(body).not.toContain("<");
  });

  it("sends an id-form address to the slug, keeping the list it was read from", async () => {
    // Dropping `?list=` would strand the reader outside the list.
    await expect(SongPage(props(UUID, { list: "list-1" }))).rejects.toThrow(
      new Redirected(`/songs/${SLUG}?list=list-1`),
    );
  });

  it("renders the song page, handed the song it read", async () => {
    const tree = await SongPage(props(SLUG));

    const boundary = handover(tree);
    expect(boundary?.props.children.type).toBe(SongDetailPage);
    const entries = boundary?.props.state?.queries ?? [];
    expect(entries).toHaveLength(1);
    const [{ queryKey, state }] = entries as [DehydratedState["queries"][number]];
    // Keyed as `useSong` keys it: the address, not the id.
    expect(queryKey).toEqual(keys.song(SLUG));
    expect((state.data as { id: string }).id).toBe(UUID);
    // The read may be minutes old, so the page must refetch it at once; newer
    // than an entry a failed prefetch left, so hydration still takes it.
    expect(state.dataUpdatedAt).toBe(1);
  });

  // What a crawler, an agent or a screen reader gets before any JavaScript:
  // the song itself, in its own language, and a title naming it.
  it("sends the song's title, credits and lyrics in the HTML", async () => {
    const tree = await SongPage(props(SLUG));

    const html = renderToString(
      <TestProviders route={`/songs/${SLUG}`}>
        {/* The shell can finish before the song's async server read. */}
        <BottomBar />
        <RouteParams params={{ id: SLUG }}>{tree}</RouteParams>
      </TestProviders>,
    );

    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain("<title>Θάλασσα Πλατιά – Μίκης Θεοδωράκης | Στίχοι — Songfolio</title>");
    expect(html).toMatch(/<h1[^>]*>Θάλασσα Πλατιά<\/h1>/);
    expect(html).toMatch(/<header[^>]*lang="el"/);
    expect(html).toContain("Μίκης Θεοδωράκης");
    // A block per line, inside the paragraph that carries the language.
    expect(html).toMatch(/<p[^>]*lang="el"[^>]*><span[^>]*>Στης θάλασσας τα βάθη<\/span>/);
  });

  it("answers 404 when the API says no such song exists", async () => {
    await expect(SongPage(props("no-such-song"))).rejects.toThrow(NotFound);
    await expect(generateMetadata(props("no-such-song"))).rejects.toThrow(NotFound);
  });

  it.each([
    [
      "a bare 404 from something in front of the API",
      () => new HttpResponse("Not Found", { status: 404 }),
    ],
    // What the Go router answers when an ingress drops the /api prefix.
    ["the API's own unmatched route", () => apiError(404, "no_route", "No such endpoint.")],
  ])("does not 404 on %s", async (_, answer) => {
    // A misrouting answers 404 for every song; that must not deindex them.
    server.use(http.get(`${API}/api/v1/songs/:ref`, answer));

    const tree = await SongPage(props(SLUG));

    expect(handover(tree)).toBeDefined();
  });

  it("renders the page to ask again, rather than redirecting, when the song cannot be read", async () => {
    server.use(http.get(`${API}/api/v1/songs/:ref`, () => HttpResponse.error()));

    // No redirect (the slug is unknown) and no 404: the client renders its own state.
    const tree = await SongPage(props(UUID, { list: "list-1" }));

    expect(structuredData(tree)).toBeNull();
    expect(handover(tree)?.props.state).toBeUndefined();
    expect(await generateMetadata(props(UUID))).toEqual({});
  });

  it("gives up on an API that hangs rather than fails, within its budget", async () => {
    shortenReadBudget();
    server.use(hanging(`${API}/api/v1/songs/:ref`));

    // Past the budget the read is an outage: the page, never a 404.
    const tree = await SongPage(props(SLUG));

    expect(structuredData(tree)).toBeNull();
    expect(handover(tree)?.props.state).toBeUndefined();
  });

  it("refuses a song carrying no address rather than redirecting to one", async () => {
    // An API older than migration 000010 omits the field; `songHref` would
    // build a permanent redirect to `/songs/undefined`.
    server.use(servingSong(makeUnaddressedSong({ id: UUID })));

    const tree = await SongPage(props(UUID));

    expect(structuredData(tree)).toBeNull();
    expect(await generateMetadata(props(UUID))).toEqual({});
  });
});

describe("a song the API says does not exist", () => {
  // The page's own words, under the search box, from which the reader can look
  // for the song they meant: a dead song link is no dead end.
  it("is named as not available, under the search", () => {
    const html = renderToString(
      <TestProviders route="/songs/no-such-song">
        <SongNotFound />
      </TestProviders>,
    );

    expect(html).toContain("<title>Song not available — Songfolio</title>");
    expect(html).toContain("No song has this address.");
    expect(html).toContain('aria-label="Search songs"');
  });
});
