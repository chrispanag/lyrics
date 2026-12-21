import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { HttpResponse, http } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { SongDetailPage } from "./SongDetailPage";
import { SongsPane } from "./SongsPane";
import { Layout } from "@/components/Layout";
import { ReaderSplit } from "@/components/ReaderSplit";
import { catalogList, catalogSongs, entechno } from "@/test/catalog";
import { API, list, listById, makeRecording, makeSong, makeUser, songByRef } from "@/test/handlers";
import { deskViewport, phoneGlobals, phoneParameters } from "@/test/viewport";

const documented = makeSong({
  id: "song-9",
  slug: "to-palio-roloi",
  title: "Το Παλιό Ρολόι",
  alt_title: "To Palio Roloi",
  notes:
    "First recorded in 1962 for the Columbia label.\nThe clock of the title is the one in the poet's room.",
  lyrics:
    "Το παλιό ρολόι χτυπά\nμεσάνυχτα στην κάμαρά μου\nκι εσύ δεν είσαι πια εδώ\nνα μου κρατάς τα χέρια μου\n\nΤο παλιό ρολόι χτυπά\nκαι μετρά τα βάσανά μου",
  credits: [
    { person_id: "person-1", name: "Μίκης Θεοδωράκης", role: "composer", position: 0 },
    { person_id: "person-6", name: "Νίκος Γκάτσος", role: "lyricist", position: 1 },
  ],
  youtube_video_id: "dQw4w9WgXcQ",
  release_year: 1962,
  recordings: [
    makeRecording({
      youtube_video_id: "dQw4w9WgXcQ",
      release_year: 1962,
      label: "Columbia",
    }),
    makeRecording({
      id: "recording-2",
      is_first: false,
      position: 1,
      release_year: 1985,
      performers: [{ person_id: "person-7", name: "Χάρις Αλεξίου", position: 0 }],
    }),
  ],
  genres: [entechno],
});

/*
 * The page is mounted under `/songs/:id`, as in the app. Each story waits for
 * the song in `play`, so the axe check sees the page and not the skeleton.
 */
const meta = {
  title: "Pages/Song",
  component: SongDetailPage,
  parameters: {
    layout: "fullscreen",
    sheet: true,
    path: "/songs/:id",
    route: "/songs/thalassa-platia",
  },
  beforeEach({ msw }) {
    msw.use(songByRef(makeSong(), documented, ...catalogSongs.slice(1)));
  },
} satisfies Meta<typeof SongDetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Most of the catalog: a composer, a year, no recording with anyone's name. */
export const Minimal: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Θάλασσα Πλατιά" })).toBeVisible();
    await expect(canvas.queryByText(/Performed by/)).toBeNull();
  },
};

export const PersonalNote: Story = {
  parameters: { route: "/songs/to-palio-roloi", user: makeUser({ id: "reader-with-note" }) },
  beforeEach({ msw }) {
    const { id, title, slug, language } = documented;
    msw.use(
      http.get(`${API}/api/v1/users/reader-with-note/notes`, () =>
        HttpResponse.json([
          { id, title, slug, language, body: "Capo 2 · Start in Am. Play the intro twice." },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    const note = await canvas.findByRole("button", { name: /^My note/ });
    await expect(note).toBeVisible();
    await expect(note.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByRole("region", { name: "Lyrics" }).getBoundingClientRect().top,
    );
    await expect(canvas.getByRole("region", { name: "Notes" })).toBeVisible();
  },
};

export const Documented: Story = {
  parameters: { route: "/songs/to-palio-roloi" },
  play: async ({ canvas }) => {
    const title = await canvas.findByRole("heading", { name: "Το Παλιό Ρολόι" });
    await expect(title).toBeVisible();

    // The title, the lyrics and the notes footnote are one printed piece: one
    // face throughout, the notes after the last verse.
    const [verse] = await canvas.findAllByText("Το παλιό ρολόι χτυπά", { selector: "span" });
    const notes = canvas.getByRole("region", { name: "Notes" });
    const face = (element: Element | null | undefined) =>
      element ? getComputedStyle(element).fontFamily : "";
    await expect(face(title)).toBe(face(verse));
    await expect(face(within(notes).getByText(/First recorded/))).toBe(face(verse));
    await expect(notes.getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByRole("region", { name: "Lyrics" }).getBoundingClientRect().bottom,
    );

    // The video waits for a press: nothing from YouTube until then.
    await expect(canvas.getByRole("button", { name: "Watch" })).toBeVisible();
    await expect(document.querySelector("iframe")).toBeNull();
  },
};

/**
 * Copied lyrics keep their lines and the gap between verses: each line is its
 * own block, and only a real break survives a selection.
 */
export const CopiesVerseByVerse: Story = {
  parameters: { route: "/songs/to-palio-roloi" },
  play: async ({ canvas }) => {
    // The refrain opens both verses; the first one is in the paragraph either way.
    const [first] = await canvas.findAllByText("Το παλιό ρολόι χτυπά", { selector: "span" });
    const lyrics = first?.parentElement;
    if (!lyrics) throw new Error("No lyrics paragraph");
    const selection = window.getSelection();
    selection?.selectAllChildren(lyrics);
    await expect(selection?.toString().trim()).toBe(documented.lyrics);
    selection?.removeAllRanges();
  },
};

/**
 * Read from a list: Back names the list and the place in it, as a running
 * head, and the foot of the song turns the page to either neighbor.
 */
export const InAList: Story = {
  parameters: { route: "/songs/frangosyriani?list=list-1" },
  beforeEach({ msw }) {
    msw.use(listById(catalogList(3)));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Back to Ρεμπέτικα, 2 of 3" }),
    ).toBeVisible();
    const turn = await canvas.findByRole("navigation", { name: "Song navigation" });
    await expect(within(turn).getByRole("link", { name: /^Previous\b/ })).toBeVisible();
    await expect(within(turn).getByRole("link", { name: /^Next\b/ })).toBeVisible();
  },
};

/** The song's tallies, left open so the axe check sees the dialog. */
export const Stats: Story = {
  play: async ({ canvas }) => {
    const stats = await canvas.findByRole("button", { name: "Stats" });
    // Enabled once the song, which carries the tallies, has arrived.
    await waitFor(() => expect(stats).toBeEnabled());
    await userEvent.click(stats);
    const sheet = await canvas.findByRole("dialog", { name: "Stats" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveTextContent("Views");
  },
};

/**
 * An admin can edit and delete any song; the page offers both, Delete behind
 * "More actions", left open so the axe check sees the menu.
 */
export const AsAdmin: Story = {
  parameters: { user: makeUser({ role: "admin" }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: /edit/i })).toBeVisible();
    const more = await canvas.findByRole("button", { name: "More actions" });
    // Held shut until the song, which the confirmation names, has arrived.
    await waitFor(() => expect(more).toBeEnabled());
    await userEvent.click(more);
    await expect(canvas.getByRole("menuitem", { name: "Delete song" })).toBeVisible();
  },
};

/** The song's own language is marked, so a screen reader voices it correctly. */
export const English: Story = {
  parameters: { route: "/songs/yesterday" },
  play: async ({ canvas }) => {
    const title = await canvas.findByRole("heading", { name: "Yesterday" });
    await expect(title.closest("[lang]")).toHaveAttribute("lang", "en");
  },
};

const longLine = makeSong({
  id: "song-10",
  slug: "makria-grammi",
  title: "Μακριά γραμμή",
  lyrics: "Κι αν η νύχτα πέσει βαριά πάνω στα σπίτια και στα στενά της γειτονιάς μας\nάλλος στίχος",
});

/**
 * A phone's width: a line too long to fit wraps, and its remainder starts
 * further in than the line did, so it never reads as the next line.
 */
export const WrappedLineOnAPhone: Story = {
  parameters: { route: "/songs/makria-grammi" },
  beforeEach({ msw }) {
    msw.use(songByRef(longLine));
  },
  decorators: [
    (Story) => (
      <div className="w-[390px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const line = await canvas.findByText(/Κι αν η νύχτα πέσει βαριά/);
    const range = document.createRange();
    range.selectNodeContents(line);
    const rows = [...range.getClientRects()];
    // Wrapped, so the check below has a continuation to measure.
    await expect(new Set(rows.map((row) => Math.round(row.top))).size).toBeGreaterThan(1);
    const [start, ...continuations] = rows.map((row) => row.left);
    await expect(Math.max(...continuations)).toBeGreaterThan((start ?? 0) + 4);
  },
};

export const NotFound: Story = {
  parameters: { route: "/songs/no-such-song" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Song was not found.");
  },
};

/*
 * A phone, 390×844, in the shell: the thin top bar of Back and the tools, the
 * bottom bar, and the lyrics between them. Before the bottom bar, the search
 * header (73px) and the tools row (68px) stacked above the title, 141px in all.
 */

const LAST_LINE = "Κι ο τελευταίος στίχος";

const longSong = makeSong({
  id: "song-11",
  slug: "makry-tragoydi",
  title: "Μακρύ τραγούδι",
  lyrics: [
    ...Array.from({ length: 60 }, (_, index) => `Στίχος ${index + 1} του τραγουδιού`),
    LAST_LINE,
  ].join("\n"),
});

/** The page in the shell, which draws the bottom bar. */
const inShell: Decorator = (Story) => (
  <Layout>
    <Story />
  </Layout>
);

const onAPhone: Story = {
  parameters: { ...phoneParameters, sheet: false, route: "/songs/makry-tragoydi" },
  globals: phoneGlobals,
  decorators: [inShell],
  beforeEach({ msw }) {
    msw.use(songByRef(longSong));
  },
};

/** The phone's chrome, found by what index.css and the page key on. */
function chrome() {
  const tools = document.querySelector<HTMLElement>('[data-sticky-header="phone"]');
  const bar = document.querySelector<HTMLElement>(".bottom-bar");
  const tabs = document.querySelector<HTMLElement>(".bottom-bar-tabs");
  const row = document.querySelector<HTMLElement>(".bottom-bar-row");
  const pill = document.querySelector<HTMLElement>(".bottom-bar-pill");
  const words = document.querySelector<HTMLElement>(".bottom-bar-pill-words");
  if (!tools || !bar || !tabs || !row || !pill || !words) {
    throw new Error("The phone's chrome is missing.");
  }
  return { tools, bar, tabs, row, pill, words };
}

/**
 * Waits for `bar` to publish its height as `--sticky-header-height`, which it
 * does from a ResizeObserver: before the browser paints, so a reader never
 * sees it missing, but after React commits, so a story measuring at once can.
 */
const published = (bar: HTMLElement) =>
  waitFor(() =>
    expect(document.documentElement.style.getPropertyValue("--sticky-header-height")).toBe(
      `${bar.offsetHeight}px`,
    ),
  );

/** Scrolls far enough down that the chrome tucks away, and waits it out. */
async function tuck() {
  window.scrollTo({ top: 600, behavior: "instant" });
  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-chrome-tucked"));
  await settled();
}

/** Waits out the bars' settle, `--duration-chrome` (250ms), with room to spare. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 400));

/**
 * At the top both bars are out; scrolled down, the top bar is gone and the
 * bottom one is its small pill, and the lyrics have more of the screen.
 */
export const PhoneChrome: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    const { tools, tabs, row, pill, words } = chrome();

    // No search header: the tools bar is the only bar above the song.
    await expect(canvas.queryByRole("combobox", { name: /search songs/i })).toBeNull();
    const top = tools.getBoundingClientRect();
    await expect(top.top).toBe(0);
    await expect(top.height).toBeLessThanOrEqual(56);
    await expect(within(tools).getByRole("button", { name: "Back" })).toBeVisible();
    // The only bar above the song publishes its height, so a control reached
    // by Tab scrolls clear of it.
    await published(tools);
    await expect(getComputedStyle(row).opacity).toBe("1");
    await expect(getComputedStyle(words).opacity).toBe("0");
    // The room between the bars at the top of the page: more than the old
    // stack above the title left, even with the bottom bar out.
    const atTop = tabs.getBoundingClientRect().top - top.bottom;
    await expect(atTop).toBeGreaterThan(844 - 141);
    const classes = [tools.className, tabs.className];

    // A little way down, the bottom bar is partway to the pill, as far as the
    // scroll has taken it: 20px down is half its 40px.
    // A finger held on the screen keeps it there.
    window.dispatchEvent(new Event("touchstart"));
    window.scrollTo({ top: 20, behavior: "instant" });
    await waitFor(() => expect(chrome().bar).toHaveAttribute("data-chrome-scrubbing"));
    // Following the scroll on a short ease, so once that has run.
    await waitFor(async () => {
      const [sx] = getComputedStyle(tabs).scale.split(" ").map(Number);
      await expect(sx).toBeGreaterThan(0.4);
      await expect(sx).toBeLessThan(0.9);
      // And the tools bar partway out of sight with it, by half its height.
      const slid = tools.getBoundingClientRect();
      await expect(slid.top).toBeCloseTo(-slid.height / 2, 0);
      // The pill's words are coming in, in the middle of the shrinking
      // surface, so it is never an empty capsule while the scroll holds it.
      await expect(Number(getComputedStyle(words).opacity)).toBeGreaterThan(0);
      const surface = tabs.getBoundingClientRect();
      const said = words.getBoundingClientRect();
      await expect(said.top + said.height / 2).toBeCloseTo(surface.top + surface.height / 2, 0);
    });
    window.dispatchEvent(new Event("touchend"));

    await tuck();

    // Drawn from the attribute on <html>: the page rendered nothing for it.
    await expect([tools.className, tabs.className]).toEqual(classes);
    await expect(tools.getBoundingClientRect().bottom).toBeLessThanOrEqual(0);
    await expect(getComputedStyle(row).opacity).toBe("0");
    await expect(getComputedStyle(words).opacity).toBe("1");
    await expect(pill).toHaveTextContent("Μακρύ τραγούδι");
    // Everything above the pill's surface is the lyrics': its hit area
    // reaches higher, but draws nothing there.
    const scrolled = tabs.getBoundingClientRect().top;
    // Measured: 733px at the top, 812px scrolled (800 with the 36px pill).
    await expect(scrolled).toBeGreaterThan(atTop + 50);
    await expect(scrolled).toBeGreaterThanOrEqual(805);

    // Back up, and both return. The tabs take no presses until they start to
    // show, so a second tap on the pill cannot land on one unseen.
    window.scrollTo({ top: 400, behavior: "instant" });
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute("data-chrome-tucked"));
    await expect(getComputedStyle(row).pointerEvents).toBe("none");
    await settled();
    await expect(tools.getBoundingClientRect().top).toBe(0);
    await expect(getComputedStyle(row).opacity).toBe("1");
    await expect(getComputedStyle(row).pointerEvents).toBe("auto");
  },
};

/**
 * An admin's tools bar, the fullest there is: Back, the text size, then Stats,
 * Add to list, Edit and More as icons. At 390px it is still one row, every
 * control on screen and none overlapping the next.
 */
export const PhoneTools: Story = {
  ...onAPhone,
  parameters: { ...onAPhone.parameters, user: makeUser({ role: "admin" }) },
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    const { tools } = chrome();
    const bar = tools.getBoundingClientRect();
    const controls = [
      within(tools).getByRole("button", { name: "Back" }),
      within(tools).getByRole("button", { name: "Decrease text size" }),
      within(tools).getByRole("button", { name: "Increase text size" }),
      within(tools).getByRole("button", { name: "Stats" }),
      within(tools).getByRole("button", { name: "Add to list" }),
      await within(tools).findByRole("link", { name: "Edit" }),
      await within(tools).findByRole("button", { name: "More actions" }),
    ].map((control) => control.getBoundingClientRect());

    await expect(bar.height).toBeLessThanOrEqual(56);
    for (const [index, control] of controls.entries()) {
      await expect(control.left).toBeGreaterThanOrEqual(0);
      await expect(control.right).toBeLessThanOrEqual(390);
      // One row, in order.
      await expect(Math.abs(control.top - (controls[0]?.top ?? 0))).toBeLessThanOrEqual(4);
      const previous = controls[index - 1];
      if (previous) await expect(control.left).toBeGreaterThanOrEqual(previous.right);
    }
  },
};

/**
 * Scrolled down, left there so the axe check sees the pill over the lyrics in
 * both themes. The tabs' own surface shrinks to the pill, whose face then
 * draws its own; thin, but a full thumb's height to press, with a chevron
 * saying it opens.
 */
export const PhonePill: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    const { tabs, pill } = chrome();
    await expect(getComputedStyle(tabs).scale).toBe("1");

    await tuck();

    // The same surface, shrunk where it stood; at rest it has faded under the
    // face's own, drawn at full size.
    await expect(chrome().tabs).toBe(tabs);
    await expect(getComputedStyle(tabs).scale).not.toBe("1");
    await expect(getComputedStyle(tabs).opacity).toBe("0");
    const surface = tabs.getBoundingClientRect();
    // Measured: 24px.
    await expect(surface.height).toBeGreaterThanOrEqual(22);
    await expect(surface.height).toBeLessThanOrEqual(26);
    // On the pill's face, which it frames.
    const face = pill.querySelector<HTMLElement>(".bottom-bar-pill-face");
    if (!face) throw new Error("The pill has no face.");
    const faceBox = face.getBoundingClientRect();
    await expect(Math.abs(faceBox.top - surface.top)).toBeLessThan(1);
    await expect(Math.abs(faceBox.width - surface.width)).toBeLessThan(1);
    // The face's own surface, on its `::before`, drawn in full at rest.
    const own = getComputedStyle(face, "::before");
    await expect(own.borderTopWidth).toBe("1px");
    await expect(own.boxShadow).not.toBe("none");
    await expect(own.opacity).toBe("1");

    // A thumb's height to press, the surface inside it.
    const target = pill.getBoundingClientRect();
    await expect(target.height).toBeGreaterThanOrEqual(44);
    await expect(target.top).toBeLessThanOrEqual(surface.top);
    await expect(target.bottom).toBeGreaterThanOrEqual(surface.bottom);
    await expect(pill.querySelector("svg.lucide-chevron-up")).not.toBeNull();

    // A press at the top of the hit area, above the surface, opens the bar.
    const above = document.elementFromPoint(target.left + target.width / 2, target.top + 2);
    await expect(pill.contains(above)).toBe(true);
  },
};

/**
 * The settle at rest is a transition on each bar's `--chrome-progress`
 * (`chrome-follows`), which the bottom bar's scale and fades and the top bar's
 * slide are drawn from, and only where motion is welcome: under reduced
 * motion the bars change at once. The test browser cannot be put in reduced
 * motion from a story, so this reads the style sheet: every rule that
 * transitions a bar's progress sits in a
 * `prefers-reduced-motion: no-preference` block.
 */
export const PhoneMorphMotion: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    const { bar, tools } = chrome();
    if (matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      for (const eased of [bar, tools]) {
        await expect(getComputedStyle(eased).transitionProperty.split(", ")).toContain(
          "--chrome-progress",
        );
        // Following the scroll is eased too, briefly: drawn as is, a flick
        // popped the bars from one end to the other.
        eased.setAttribute("data-chrome-scrubbing", "");
        try {
          await expect(getComputedStyle(eased).transitionDuration).toBe("0.1s");
        } finally {
          eased.removeAttribute("data-chrome-scrubbing");
        }
      }
    }

    const transitions: { media: string[] }[] = [];
    // A part that asks for its bar's progress with `inherit` is left behind
    // by WebKit (index.css, `chrome-follows`); Chromium draws it right, so
    // only the style sheet shows the mistake here.
    const inheritsProgress: string[] = [];
    const walk = (rules: CSSRuleList, media: string[]) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) walk(rule.cssRules, [...media, rule.conditionText]);
        else if (rule instanceof CSSStyleRule) {
          // A rule setting only the duration counts too: unguarded, it would
          // ease every property (`transition-property` defaults to `all`).
          const eases = rule.style.transition || rule.style.transitionDuration;
          if (rule.selectorText.includes("chrome-follows") && eases) {
            transitions.push({ media });
          }
          if (rule.style.getPropertyValue("--chrome-progress").trim() === "inherit") {
            inheritsProgress.push(rule.selectorText);
          }
          if (rule.cssRules.length > 0) walk(rule.cssRules, media);
        } else if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules, media);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        walk(sheet.cssRules, []);
      } catch {
        // A cross-origin sheet (a font's) cannot be read, and is not ours.
      }
    }
    await expect(inheritsProgress).toEqual([]);
    await expect(transitions.length).toBeGreaterThan(0);
    for (const { media } of transitions) {
      await expect(
        media.some((query) => query.includes("prefers-reduced-motion: no-preference")),
      ).toBe(true);
    }
  },
};

/** At the very end of the song, the last line scrolls clear of the bar at its full height. */
export const PhoneLastLine: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    const last = await canvas.findByText(LAST_LINE);
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    await settled();

    const { bar, pill } = chrome();
    const line = last.getBoundingClientRect();
    // The bar's box is where the expanded tabs sit; the pill sits inside it.
    await expect(line.bottom).toBeLessThanOrEqual(bar.getBoundingClientRect().top);
    await expect(line.bottom).toBeLessThanOrEqual(pill.getBoundingClientRect().top);
  },
};

/** The bar's Search opens a full-screen sheet with the field ready to type in. */
export const PhoneSearch: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));

    const sheet = await canvas.findByRole("dialog", { name: "Search" });
    await expect(sheet).toBeVisible();
    const field = await within(sheet).findByRole("combobox", { name: /search songs/i });
    await waitFor(() => expect(field).toHaveFocus());
    // The field sits at the top, clear of where a keyboard rises.
    await expect(field.getBoundingClientRect().top).toBeLessThan(844 / 4);
  },
};

/**
 * Read from a list on a phone: the running head shares the tools' one row,
 * its name cut short before it reaches them, and the title sits straight
 * under the bar, with nothing between them.
 */
export const PhoneInAList: Story = {
  parameters: { ...phoneParameters, sheet: false, route: "/songs/frangosyriani?list=list-1" },
  globals: phoneGlobals,
  decorators: [inShell],
  beforeEach({ msw }) {
    msw.use(listById(catalogList(3)));
  },
  play: async ({ canvas }) => {
    const back = await canvas.findByRole("button", { name: /^Back to Ρεμπέτικα/ });
    const stats = canvas.getByRole("button", { name: "Stats" });
    const head = back.getBoundingClientRect();
    await expect(head.right).toBeLessThanOrEqual(stats.getBoundingClientRect().left);
    await expect(Math.abs(head.top - stats.getBoundingClientRect().top)).toBeLessThan(12);

    const title = await canvas.findByRole("heading", { level: 1 });
    const tools = back.closest("[data-sticky-header]");
    if (!tools) throw new Error("Back is not in the song's header.");
    await expect(
      title.getBoundingClientRect().top - tools.getBoundingClientRect().bottom,
    ).toBeLessThan(32);
  },
};

/*
 * A desk, in the shell with the catalog beside the song, as the reader route
 * lays them out. The song's own pane decides the tier, not the window: the
 * navigation rail and the list take their share first.
 */

/** The shell, and the catalog and the song side by side in it. */
const besideTheList: Decorator = (Story) => (
  <Layout>
    <ReaderSplit catalog={<SongsPane />}>
      <Story />
    </ReaderSplit>
  </Layout>
);

/** Documented, and long enough to scroll, so the desk stories have a full song. */
const deskSong = makeSong({
  ...documented,
  id: "song-12",
  slug: "megalo-tragoydi",
  title: "Μεγάλο τραγούδι",
  lyrics: longSong.lyrics ?? "",
});

/**
 * `deskSong` beside the list, in a desk window of the given size. The panes
 * start past the 4rem rail, the 24rem list and the 0.5rem gap between them:
 * the song's sheet, and its article, at 28.5rem (456px).
 */
const SONG_PANE_LEFT = 456;

function atADesk(width: number, height: number): Story {
  const desk = deskViewport(width, height);
  return {
    parameters: { ...desk.parameters, sheet: false, route: "/songs/megalo-tragoydi" },
    globals: desk.globals,
    decorators: [besideTheList],
    beforeEach({ msw }) {
      msw.use(
        songByRef(deskSong),
        http.get(`${API}/api/v1/songs`, () => HttpResponse.json(list(catalogSongs))),
      );
    },
  };
}

/** Waits for the whole song, then finds the parts the desk stories measure. */
async function songParts(canvas: ReturnType<typeof within>) {
  await canvas.findByText(LAST_LINE);
  return {
    details: canvas.getByRole("complementary", { name: "Song details" }),
    lyrics: canvas.getByRole("region", { name: "Lyrics" }),
    title: canvas.getByRole("heading", { level: 1, name: "Μεγάλο τραγούδι" }),
  };
}

/**
 * Checks the one reading column a desk shows: the title, the credits and the
 * lyrics stacked in a 40rem column centered in the song's pane.
 */
async function oneCenteredColumn(canvas: ReturnType<typeof within>) {
  const { details, lyrics, title } = await songParts(canvas);
  const article = canvas.getByRole("article");
  // The pane has its width once the list is the wider one beside it.
  await waitFor(() => expect(article.getBoundingClientRect().left).toBe(SONG_PANE_LEFT));
  const pane = article.getBoundingClientRect();
  const column = lyrics.getBoundingClientRect();

  // About 40rem, and as far from either edge of the pane.
  await expect(Math.abs(column.width - 640)).toBeLessThanOrEqual(1);
  await expect(Math.abs(column.left - pane.left - (pane.right - column.right))).toBeLessThanOrEqual(
    16,
  );
  // The title and the credits on the same column, in that order, above the
  // lyrics: nothing sits beside them.
  for (const part of [title, details]) {
    await expect(Math.abs(part.getBoundingClientRect().left - column.left)).toBeLessThanOrEqual(1);
  }
  await expect(details.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    title.getBoundingClientRect().bottom,
  );
  await expect(details.getBoundingClientRect().bottom).toBeLessThanOrEqual(column.top);
  return { details, lyrics };
}

/**
 * 1440×900: the song's pane is 61rem, and the song is one 40rem column in it.
 * The credits run on as a band of a line or two under the title, not a column
 * of their own; the recordings and tallies are behind their buttons. Watch
 * plays the video between the credits and the lyrics, as wide as the column.
 */
export const AtADesk: Story = {
  ...atADesk(1440, 900),
  play: async ({ canvas }) => {
    const { details, lyrics } = await oneCenteredColumn(canvas);

    // Performed by, Music, Lyrics and Year side by side, not a row each.
    const credits = within(details).getAllByRole("term");
    await expect(credits.length).toBeGreaterThanOrEqual(3);
    const firstTop = credits[0]?.getBoundingClientRect().top ?? 0;
    await expect(credits[1]?.getBoundingClientRect().top).toBeCloseTo(firstTop, 0);

    await expect(canvas.getByRole("button", { name: "Stats" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Show all 2 recordings" })).toBeVisible();
    await expect(document.querySelector("iframe")).toBeNull();

    await userEvent.click(canvas.getByRole("button", { name: "Watch" }));

    const player = await canvas.findByTitle("Μεγάλο τραγούδι on YouTube");
    const frame = player.getBoundingClientRect();
    const column = lyrics.getBoundingClientRect();
    await expect(Math.abs(frame.left - column.left)).toBeLessThanOrEqual(1);
    await expect(Math.abs(frame.width - column.width)).toBeLessThanOrEqual(1);
    await expect(frame.bottom).toBeLessThanOrEqual(column.top);
  },
};

/**
 * 1920×1080: the song's pane is 91rem, far wider than a line. The column stays
 * 40rem and centered, with the room left over on either side.
 */
export const AtAWideDesk: Story = {
  ...atADesk(1920, 1080),
  play: async ({ canvas }) => {
    await oneCenteredColumn(canvas);
  },
};
