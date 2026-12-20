// @vitest-environment node
import NotFound from "@/app/not-found";
import Home from "@/app/(shell)/(reader)/page";
import ListPane from "@/app/(shell)/(reader)/lists/[listId]/page";
import { generateMetadata as directory } from "@/app/(shell)/(plain)/composers/page";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import About, { generateMetadata as about } from "@/app/(shell)/(plain)/about/page";
import Privacy, { generateMetadata as privacy } from "@/app/(shell)/(plain)/privacy/page";
import Developers, { generateMetadata as developers } from "@/app/(shell)/(plain)/developers/page";
import { generateMetadata as catalog } from "@/app/(shell)/(plain)/catalog/page";

let preference: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) =>
      key === "songfolio-locale" && preference ? { value: preference } : undefined,
  }),
}));
it.each([undefined, "en"])(
  "renders information pages and metadata for cookie %s",
  async (locale) => {
    preference = locale;
    const english = locale === "en";
    expect(renderToStaticMarkup(await About())).toContain(
      english ? "About Songfolio" : "Σχετικά με το Songfolio",
    );
    expect(renderToStaticMarkup(await Privacy())).toContain(
      english ? "for one year" : "για έναν χρόνο",
    );
    expect((await Home()).props.t.about).toBe(english ? "About" : "Σχετικά");
    expect(renderToStaticMarkup(await ListPane())).toContain(
      english ? "Select a song" : "Επιλέξτε τραγούδι",
    );
    expect((await NotFound()).props.t.pageNotFound).toBe(
      english ? "Page not found" : "Η σελίδα δεν βρέθηκε",
    );
    expect((await directory()).openGraph.locale).toBe(english ? "en_US" : "el_GR");
    const api = renderToStaticMarkup(await Developers());
    expect(api).toContain(english ? "Find a song" : "Εύρεση τραγουδιού");
    expect(api).toContain("GET /api/v1/songs/{slug}");
    for (const generate of [about, privacy, developers, catalog]) {
      const metadata = await generate();
      expect(metadata.description).toMatch(english ? /^[A-Z]/ : /^[Α-Ω]/);
    }
  },
);
