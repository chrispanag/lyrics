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

    const [verse] = await canvas.findAllByText("Το παλιό ρολόι χτυπά", { selector: "span" });
    const notes = canvas.getByRole("region", { name: "Notes" });
    const face = (element: Element | null | undefined) =>
      element ? getComputedStyle(element).fontFamily : "";
    await expect(face(title)).toBe(face(verse));
    await expect(face(within(notes).getByText(/First recorded/))).toBe(face(verse));
    await expect(notes.getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByRole("region", { name: "Lyrics" }).getBoundingClientRect().bottom,
    );

    await expect(canvas.getByRole("button", { name: "Watch" })).toBeVisible();
    await expect(document.querySelector("iframe")).toBeNull();
  },
};

export const CopiesVerseByVerse: Story = {
  parameters: { route: "/songs/to-palio-roloi" },
  play: async ({ canvas }) => {
    const [first] = await canvas.findAllByText("Το παλιό ρολόι χτυπά", { selector: "span" });
    const lyrics = first?.parentElement;
    if (!lyrics) throw new Error("No lyrics paragraph");
    const selection = window.getSelection();
    selection?.selectAllChildren(lyrics);
    await expect(selection?.toString().trim()).toBe(documented.lyrics);
    selection?.removeAllRanges();
  },
};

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

export const Stats: Story = {
  play: async ({ canvas }) => {
    const stats = await canvas.findByRole("button", { name: "Stats" });
    await waitFor(() => expect(stats).toBeEnabled());
    await userEvent.click(stats);
    const sheet = await canvas.findByRole("dialog", { name: "Stats" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveTextContent("Views");
  },
};

export const AsAdmin: Story = {
  parameters: { user: makeUser({ role: "admin" }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: /edit/i })).toBeVisible();
    const more = await canvas.findByRole("button", { name: "More actions" });
    await waitFor(() => expect(more).toBeEnabled());
    await userEvent.click(more);
    await expect(canvas.getByRole("menuitem", { name: "Delete song" })).toBeVisible();
  },
};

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

const published = (bar: HTMLElement) =>
  waitFor(() =>
    expect(document.documentElement.style.getPropertyValue("--sticky-header-height")).toBe(
      `${bar.offsetHeight}px`,
    ),
  );

async function tuck() {
  window.scrollTo({ top: 600, behavior: "instant" });
  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-chrome-tucked"));
  await settled();
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 400));

export const PhoneChrome: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    const { tools, tabs, row, pill, words } = chrome();

    await expect(canvas.queryByRole("combobox", { name: /search songs/i })).toBeNull();
    const top = tools.getBoundingClientRect();
    await expect(top.top).toBe(0);
    await expect(top.height).toBeLessThanOrEqual(56);
    await expect(within(tools).getByRole("button", { name: "Back" })).toBeVisible();
    await published(tools);
    await expect(getComputedStyle(row).opacity).toBe("1");
    await expect(getComputedStyle(words).opacity).toBe("0");
    const atTop = tabs.getBoundingClientRect().top - top.bottom;
    await expect(atTop).toBeGreaterThan(844 - 141);
    const classes = [tools.className, tabs.className];

    window.dispatchEvent(new Event("touchstart"));
    window.scrollTo({ top: 20, behavior: "instant" });
    await waitFor(() => expect(chrome().bar).toHaveAttribute("data-chrome-scrubbing"));
    await waitFor(async () => {
      const [sx] = getComputedStyle(tabs).scale.split(" ").map(Number);
      await expect(sx).toBeGreaterThan(0.4);
      await expect(sx).toBeLessThan(0.9);
      const slid = tools.getBoundingClientRect();
      await expect(slid.top).toBeCloseTo(-slid.height / 2, 0);
      await expect(Number(getComputedStyle(words).opacity)).toBeGreaterThan(0);
      const surface = tabs.getBoundingClientRect();
      const said = words.getBoundingClientRect();
      await expect(said.top + said.height / 2).toBeCloseTo(surface.top + surface.height / 2, 0);
    });
    window.dispatchEvent(new Event("touchend"));

    await tuck();

    await expect([tools.className, tabs.className]).toEqual(classes);
    await expect(tools.getBoundingClientRect().bottom).toBeLessThanOrEqual(0);
    await expect(getComputedStyle(row).opacity).toBe("0");
    await expect(getComputedStyle(words).opacity).toBe("1");
    await expect(pill).toHaveTextContent("Μακρύ τραγούδι");
    const scrolled = tabs.getBoundingClientRect().top;
    await expect(scrolled).toBeGreaterThan(atTop + 50);
    await expect(scrolled).toBeGreaterThanOrEqual(805);

    window.scrollTo({ top: 400, behavior: "instant" });
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute("data-chrome-tucked"));
    await expect(getComputedStyle(row).pointerEvents).toBe("none");
    await settled();
    await expect(tools.getBoundingClientRect().top).toBe(0);
    await expect(getComputedStyle(row).opacity).toBe("1");
    await expect(getComputedStyle(row).pointerEvents).toBe("auto");
  },
};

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
      await expect(Math.abs(control.top - (controls[0]?.top ?? 0))).toBeLessThanOrEqual(4);
      const previous = controls[index - 1];
      if (previous) await expect(control.left).toBeGreaterThanOrEqual(previous.right);
    }
  },
};

export const PhonePill: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    const { tabs, pill } = chrome();
    await expect(getComputedStyle(tabs).scale).toBe("1");

    await tuck();

    await expect(chrome().tabs).toBe(tabs);
    await expect(getComputedStyle(tabs).scale).not.toBe("1");
    await expect(getComputedStyle(tabs).opacity).toBe("0");
    const surface = tabs.getBoundingClientRect();
    await expect(surface.height).toBeGreaterThanOrEqual(22);
    await expect(surface.height).toBeLessThanOrEqual(26);
    const face = pill.querySelector<HTMLElement>(".bottom-bar-pill-face");
    if (!face) throw new Error("The pill has no face.");
    const faceBox = face.getBoundingClientRect();
    await expect(Math.abs(faceBox.top - surface.top)).toBeLessThan(1);
    await expect(Math.abs(faceBox.width - surface.width)).toBeLessThan(1);
    const own = getComputedStyle(face, "::before");
    await expect(own.borderTopWidth).toBe("1px");
    await expect(own.boxShadow).not.toBe("none");
    await expect(own.opacity).toBe("1");

    const target = pill.getBoundingClientRect();
    await expect(target.height).toBeGreaterThanOrEqual(44);
    await expect(target.top).toBeLessThanOrEqual(surface.top);
    await expect(target.bottom).toBeGreaterThanOrEqual(surface.bottom);
    await expect(pill.querySelector("svg.lucide-chevron-up")).not.toBeNull();

    const above = document.elementFromPoint(target.left + target.width / 2, target.top + 2);
    await expect(pill.contains(above)).toBe(true);
  },
};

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
        eased.setAttribute("data-chrome-scrubbing", "");
        try {
          await expect(getComputedStyle(eased).transitionDuration).toBe("0.1s");
        } finally {
          eased.removeAttribute("data-chrome-scrubbing");
        }
      }
    }

    const transitions: { media: string[] }[] = [];
    const inheritsProgress: string[] = [];
    const walk = (rules: CSSRuleList, media: string[]) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) walk(rule.cssRules, [...media, rule.conditionText]);
        else if (rule instanceof CSSStyleRule) {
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
      } catch {}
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

export const PhoneLastLine: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    const last = await canvas.findByText(LAST_LINE);
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    await settled();

    const { bar, pill } = chrome();
    const line = last.getBoundingClientRect();
    await expect(line.bottom).toBeLessThanOrEqual(bar.getBoundingClientRect().top);
    await expect(line.bottom).toBeLessThanOrEqual(pill.getBoundingClientRect().top);
  },
};

export const PhoneSearch: Story = {
  ...onAPhone,
  play: async ({ canvas }) => {
    await canvas.findByText(LAST_LINE);
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));

    const sheet = await canvas.findByRole("dialog", { name: "Search" });
    await expect(sheet).toBeVisible();
    const field = await within(sheet).findByRole("combobox", { name: /search songs/i });
    await waitFor(() => expect(field).toHaveFocus());
    await expect(field.getBoundingClientRect().top).toBeLessThan(844 / 4);
  },
};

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

const besideTheList: Decorator = (Story) => (
  <Layout>
    <ReaderSplit catalog={<SongsPane />}>
      <Story />
    </ReaderSplit>
  </Layout>
);

const deskSong = makeSong({
  ...documented,
  id: "song-12",
  slug: "megalo-tragoydi",
  title: "Μεγάλο τραγούδι",
  lyrics: longSong.lyrics ?? "",
});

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

async function songParts(canvas: ReturnType<typeof within>) {
  await canvas.findByText(LAST_LINE);
  return {
    details: canvas.getByRole("complementary", { name: "Song details" }),
    lyrics: canvas.getByRole("region", { name: "Lyrics" }),
    title: canvas.getByRole("heading", { level: 1, name: "Μεγάλο τραγούδι" }),
  };
}

async function oneCenteredColumn(canvas: ReturnType<typeof within>) {
  const { details, lyrics, title } = await songParts(canvas);
  const article = canvas.getByRole("article");
  await waitFor(() => expect(article.getBoundingClientRect().left).toBe(SONG_PANE_LEFT));
  const pane = article.getBoundingClientRect();
  const column = lyrics.getBoundingClientRect();

  await expect(Math.abs(column.width - 640)).toBeLessThanOrEqual(1);
  await expect(Math.abs(column.left - pane.left - (pane.right - column.right))).toBeLessThanOrEqual(
    16,
  );
  for (const part of [title, details]) {
    await expect(Math.abs(part.getBoundingClientRect().left - column.left)).toBeLessThanOrEqual(1);
  }
  await expect(details.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    title.getBoundingClientRect().bottom,
  );
  await expect(details.getBoundingClientRect().bottom).toBeLessThanOrEqual(column.top);
  return { details, lyrics };
}

export const AtADesk: Story = {
  ...atADesk(1440, 900),
  play: async ({ canvas }) => {
    const { details, lyrics } = await oneCenteredColumn(canvas);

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

export const AtAWideDesk: Story = {
  ...atADesk(1920, 1080),
  play: async ({ canvas }) => {
    await oneCenteredColumn(canvas);
  },
};
