import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { Profiler } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { keys } from "@/api/hooks";
import { Layout } from "./Layout";
import { StickyHeader } from "./SearchHeader";
import { CATALOG_SEARCH_ATTRIBUTE, SearchField } from "./SearchField";
import { modalIsOpen } from "@/lib/modal";
import { Link, NavigationProvider } from "@/lib/navigation";
import { recordingBackend } from "@/test/backend";
import {
  CHROME_PROGRESS_PROPERTY,
  CHROME_SCRUBBING_ATTRIBUTE,
  CHROME_TUCKED_ATTRIBUTE,
  revealChrome,
} from "@/lib/scrollChrome";
import { catalogList } from "@/test/catalog";
import { API, list, listById, makeList, makeSong, makeUser } from "@/test/handlers";
import { recordRequests } from "@/test/requests";
import { renderWithProviders } from "@/test/render";
import { CurrentAddress } from "@/test/routes";
import {
  scrollDown,
  scrollEnd,
  scrollToY,
  scrollUp,
  setPageLength,
  setScrollY,
} from "@/test/scroll";
import { server } from "@/test/server";

beforeEach(() => setScrollY(0));

const rail = () => screen.getByRole("complementary");
const bar = () => screen.getByRole("navigation", { name: "Navigation" });

const lit = (navigation: HTMLElement) => {
  const links = within(navigation).queryAllByRole("link", { current: "page" });
  const names = ["Browse", "Catalog", "Lists", "Profile", "Admin"].filter((name) =>
    links.includes(within(navigation).queryByRole("link", { name }) as HTMLElement),
  );
  expect(names).toHaveLength(links.length);
  return names;
};

describe("Layout navigation", () => {
  const routesToProfile = (navigation: HTMLElement) =>
    within(navigation)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === "/profile");

  it("reaches the profile from the rail's picture rather than a link", () => {
    renderWithProviders(<Layout />, { user: makeUser({ display_name: "Christos" }) });

    const nav = within(rail()).getByRole("navigation");
    expect(routesToProfile(nav)).toHaveLength(1);
    expect(routesToProfile(nav)[0]).toBe(within(nav).getByRole("link", { name: /Christos/ }));
  });

  it("names every link on the rail, the brand's mark leading home", () => {
    renderWithProviders(<Layout />, {
      user: makeUser({ display_name: "Christos", role: "admin" }),
    });

    const links = within(rail()).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/",
      "/catalog",
      "/lists",
      "/admin",
      "/profile",
    ]);
    expect(links[0]).toHaveAccessibleName("Songfolio");
    for (const [index, name] of ["Browse", "Catalog", "Lists", "Admin"].entries()) {
      expect(links[index + 1]).toHaveAccessibleName(name);
    }
    expect(links[5]).toHaveAccessibleName(/^Christos/);
  });

  it("offers no control to put the rail away", () => {
    renderWithProviders(<Layout />, { user: makeUser() });

    expect(within(rail()).queryByRole("button")).not.toBeInTheDocument();
  });

  it("names its entries under their icons on a touch screen, but not the brand or the picture", () => {
    renderWithProviders(<Layout />, {
      user: makeUser({ display_name: "Christos", role: "admin" }),
    });

    const caption = (name: string | RegExp) =>
      within(rail()).getByRole("link", { name }).querySelector(".pointer-coarse\\:block");
    for (const name of ["Browse", "Catalog", "Lists", "Admin"]) {
      expect(caption(name)).toHaveClass("hidden", "pointer-coarse:block");
      expect(caption(name)).toHaveAttribute("aria-hidden", "true");
      expect(caption(name)).toHaveTextContent(name);
      const label = within(rail())
        .getByRole("link", { name })
        .querySelector<HTMLElement>(":scope > span:not([aria-hidden])");
      expect(label).toHaveClass("pointer-coarse:opacity-0!");
      expect(label).not.toHaveClass("hidden");
    }
    expect(caption("Songfolio")).toBeNull();
    expect(caption(/^Christos/)).toBeNull();
  });

  it("keeps the rail's link for a guest, who has no picture to press", () => {
    renderWithProviders(<Layout />, { user: null });

    expect(routesToProfile(within(rail()).getByRole("navigation"))).toHaveLength(1);
    expect(within(rail()).getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it.each([
    { route: "/", entry: "Browse" },
    { route: "/catalog", entry: "Catalog" },
    { route: "/people", entry: "Catalog" },
    { route: "/performers", entry: "Catalog" },
    { route: "/composers", entry: "Catalog" },
    { route: "/lyricists", entry: "Catalog" },
    { route: "/songs/thalassa-platia", entry: "Browse" },
    { route: "/lists", entry: "Lists" },
    { route: "/lists/list-1", entry: "Lists" },
    { route: "/songs/thalassa-platia?list=list-1", entry: "Lists" },
  ])("lights $entry, and only it, at $route, on the rail and the bar", ({ route, entry }) => {
    server.use(listById(makeList()));
    renderWithProviders(<Layout />, { route, user: makeUser() });

    expect(lit(rail())).toEqual([entry]);
    expect(lit(bar())).toEqual([entry]);
  });
});

it("warms navigation on intent and skips the current destination", () => {
  const backend = recordingBackend();
  renderWithProviders(
    <NavigationProvider backend={backend}>
      <Layout />
    </NavigationProvider>,
  );
  expect(backend.prefetch).not.toHaveBeenCalled();
  for (const nav of [bar(), rail()]) {
    const press = (name: string) =>
      fireEvent.pointerDown(within(nav).getByRole("link", { name }), { pointerType: "mouse" });
    press("Browse");
    expect(backend.prefetch).not.toHaveBeenCalled();
    press("Catalog");
    expect(backend.prefetch).toHaveBeenCalledExactlyOnceWith("/catalog");
    backend.prefetch.mockClear();
  }
});

describe("Lists link prefetch", () => {
  const listsLink = () =>
    within(screen.getByRole("complementary")).getByRole("link", { name: "Lists" });

  it("loads the lists on a press when signed in", async () => {
    const requests = recordRequests((path) => path === "/api/v1/lists");
    try {
      renderWithProviders(<Layout />, { user: makeUser() });
      fireEvent.pointerDown(listsLink());

      await waitFor(() => expect(requests.paths).toEqual(["/api/v1/lists"]));
    } finally {
      requests.stop();
    }
  });

  it("loads the lists on focus when signed in", async () => {
    const requests = recordRequests((path) => path === "/api/v1/lists");
    try {
      renderWithProviders(<Layout />, { user: makeUser() });
      act(() => listsLink().focus());

      await waitFor(() => expect(requests.paths).toEqual(["/api/v1/lists"]));
    } finally {
      requests.stop();
    }
  });

  it("loads them from the bar's tab too", async () => {
    const requests = recordRequests((path) => path === "/api/v1/lists");
    try {
      renderWithProviders(<Layout />, { user: makeUser() });
      fireEvent.pointerDown(within(bar()).getByRole("link", { name: "Lists" }));

      await waitFor(() => expect(requests.paths).toEqual(["/api/v1/lists"]));
    } finally {
      requests.stop();
    }
  });

  it("loads nothing for a guest", async () => {
    const requests = recordRequests((path) => path === "/api/v1/lists");
    try {
      renderWithProviders(<Layout />, { user: null });
      expect(screen.queryByRole("link", { name: "Lists" })).toBeNull();
      for (const link of screen.getAllByRole("link")) {
        fireEvent.pointerDown(link);
        act(() => link.focus());
      }
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(requests.paths).toEqual([]);
    } finally {
      requests.stop();
    }
  });
});

describe("Bottom bar", () => {
  const tabs = () => within(bar()).getAllByRole("link");
  const searchButton = () => within(bar()).getByRole("button", { name: "Search" });
  const tucked = () => document.documentElement.hasAttribute(CHROME_TUCKED_ATTRIBUTE);

  it("offers a reader Browse, Catalog, Lists and their Profile, and Search", () => {
    renderWithProviders(<Layout />, { user: makeUser({ display_name: "Christos" }) });

    for (const [index, name] of ["Browse", "Catalog", "Lists", "Profile"].entries()) {
      expect(tabs()[index]).toBe(within(bar()).getByRole("link", { name }));
    }
    expect(tabs().map((tab) => tab.getAttribute("href"))).toEqual([
      "/",
      "/catalog",
      "/lists",
      "/profile",
    ]);
    expect(searchButton()).toBeInTheDocument();
  });

  it("offers a guest Browse, Catalog and Profile, and no Lists", () => {
    renderWithProviders(<Layout />, { user: null });

    expect(tabs().map((tab) => tab.textContent)).toEqual(["Browse", "Catalog", "Profile"]);
  });

  it("leaves Admin to Profile, lit across the console", () => {
    renderWithProviders(<Layout />, {
      route: "/admin/genres",
      user: makeUser({ role: "admin" }),
    });

    expect(within(bar()).queryByRole("link", { name: "Admin" })).toBeNull();
    expect(lit(bar())).toEqual(["Profile"]);
    expect(lit(rail())).toEqual(["Admin"]);
  });

  it("lights Profile on the profile", () => {
    renderWithProviders(<Layout />, { route: "/profile", user: makeUser() });

    expect(lit(bar())).toEqual(["Profile"]);
  });

  it("is a landmark, out from the start", () => {
    renderWithProviders(<Layout />);

    expect(bar().tagName).toBe("NAV");
    expect(tucked()).toBe(false);
  });

  it("tucks away on the way down and comes back on the way up", () => {
    renderWithProviders(<Layout />);

    scrollDown();
    expect(tucked()).toBe(true);

    scrollUp();
    expect(tucked()).toBe(false);
  });

  it("keeps its tabs in the accessibility tree while tucked", () => {
    renderWithProviders(<Layout />, { user: makeUser() });

    scrollDown();

    expect(tucked()).toBe(true);
    expect(bar()).not.toHaveAttribute("aria-hidden");
    expect(within(bar()).getByRole("link", { name: "Lists" })).toBeInTheDocument();
  });

  const shell = () => bar().parentElement as HTMLElement;
  const progress = () => Number(shell().style.getPropertyValue(CHROME_PROGRESS_PROPERTY));
  const scrubbing = () => shell().hasAttribute(CHROME_SCRUBBING_ATTRIBUTE);

  it("stays tucked through a little jitter up", () => {
    renderWithProviders(<Layout />);

    scrollToY(300);
    expect(tucked()).toBe(true);
    expect(progress()).toBe(1);

    scrollToY(295);
    expect(tucked()).toBe(true);
    scrollEnd();
    expect(tucked()).toBe(true);
    expect(progress()).toBe(1);
  });

  it("draws a scroll in the frame after it, once", () => {
    renderWithProviders(<Layout />);
    const frames: FrameRequestCallback[] = [];
    const request = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((callback) => frames.push(callback));
    try {
      for (const y of [5, 10, 20]) {
        setScrollY(y);
        fireEvent.scroll(window);
      }
      expect(progress()).toBe(0);
      expect(tucked()).toBe(false);
      expect(frames).toHaveLength(1);

      act(() => frames[0]?.(performance.now()));
      expect(progress()).toBe(0.5);
      expect(scrubbing()).toBe(true);

      for (const y of [30, 40]) {
        setScrollY(y);
        fireEvent.scroll(window);
      }
      expect(tucked()).toBe(false);
      act(() => frames[1]?.(performance.now()));
      expect(tucked()).toBe(true);
    } finally {
      request.mockRestore();
    }
  });

  it("follows the scroll pixel for pixel, scrubbing while it does", () => {
    renderWithProviders(<Layout />);
    expect(scrubbing()).toBe(false);

    scrollToY(1);
    expect(progress()).toBe(0.025);
    expect(scrubbing()).toBe(true);
    scrollToY(10);
    expect(progress()).toBe(0.25);
    scrollToY(20);
    expect(progress()).toBe(0.5);
    expect(tucked()).toBe(false);
    scrollToY(40);
    expect(progress()).toBe(1);
    expect(tucked()).toBe(true);

    scrollToY(400);
    scrollToY(390);
    expect(progress()).toBe(0.75);
    expect(tucked()).toBe(false);
    scrollToY(395);
    expect(progress()).toBe(0.875);
  });

  it("comes out by the top without a jump", () => {
    renderWithProviders(<Layout />);

    scrollToY(20);
    scrollEnd();
    expect(progress()).toBe(1);

    scrollToY(19);
    expect(progress()).toBe(0.95);
    scrollToY(10);
    expect(progress()).toBe(0.5);
    scrollToY(0);
    expect(progress()).toBe(0);
  });

  it("settles at one end when the scroll comes to rest", () => {
    renderWithProviders(<Layout />);

    scrollToY(15);
    scrollEnd();
    expect(progress()).toBe(0);
    expect(tucked()).toBe(false);
    expect(scrubbing()).toBe(false);

    scrollToY(35);
    scrollEnd();
    expect(progress()).toBe(1);
    expect(tucked()).toBe(true);

    scrollToY(25);
    scrollEnd();
    expect(progress()).toBe(0);
    expect(tucked()).toBe(false);
  });

  it("stays out through the bounce at the top", () => {
    renderWithProviders(<Layout />);

    scrollToY(-30);
    scrollToY(-10);
    scrollToY(0);
    scrollEnd();

    expect(progress()).toBe(0);
    expect(tucked()).toBe(false);
  });

  it("stays out at the top when brought out in the bounce", () => {
    renderWithProviders(<Layout />);

    setScrollY(-30);
    act(() => revealChrome());
    scrollToY(0);
    scrollEnd();

    expect(progress()).toBe(0);
    expect(tucked()).toBe(false);
  });

  it("settles by the way the reader went, not by the jitter", () => {
    renderWithProviders(<Layout />);

    scrollToY(25);
    scrollToY(24);
    scrollEnd();
    expect(progress()).toBe(1);
    expect(tucked()).toBe(true);
  });

  it("waits for the finger to lift before it settles", () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(<Layout />);

      fireEvent.touchStart(window);
      scrollToY(30);
      act(() => vi.advanceTimersByTime(1000));
      scrollEnd();
      expect(progress()).toBe(0.75);
      expect(scrubbing()).toBe(true);

      fireEvent.touchEnd(window);
      act(() => vi.advanceTimersByTime(100));
      expect(progress()).toBe(0.75);
      act(() => vi.advanceTimersByTime(100));
      expect(progress()).toBe(1);
      expect(tucked()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays as it is at the end of the page, through the bounce", () => {
    renderWithProviders(<Layout />);
    setPageLength(1000);

    scrollToY(500);
    expect(tucked()).toBe(true);

    scrollToY(1000);
    expect(tucked()).toBe(true);
    scrollToY(1040);
    scrollToY(1000);
    expect(tucked()).toBe(true);
    expect(progress()).toBe(1);

    scrollToY(960);
    expect(tucked()).toBe(false);
    expect(progress()).toBe(0);
  });

  it("stays out at the end of the page, through the bounce", () => {
    renderWithProviders(<Layout />);
    setPageLength(1000);
    scrollToY(1000);
    expect(tucked()).toBe(true);

    act(() => revealChrome());
    scrollToY(1060);
    scrollToY(1000);
    scrollEnd();

    expect(tucked()).toBe(false);
    expect(progress()).toBe(0);
  });

  it("comes back on a new screen", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Layout>
        <Link href="/lists">Your lists</Link>
      </Layout>,
      { user: makeUser() },
    );
    scrollDown();
    expect(tucked()).toBe(true);

    await user.click(screen.getByRole("link", { name: "Your lists" }));

    await waitFor(() => expect(tucked()).toBe(false));
  });

  describe("a tap on the tab already lit", () => {
    const renderAt = (route: string) =>
      renderWithProviders(
        <Layout>
          <CurrentAddress />
        </Layout>,
        { route, user: makeUser() },
      );

    it("goes back to the top of its screen rather than reloading it", async () => {
      const user = userEvent.setup();
      renderAt("/lists");
      scrollDown();
      vi.mocked(window.scrollTo).mockClear();

      await user.click(within(bar()).getByRole("link", { name: "Lists" }));

      expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0 });
      expect(tucked()).toBe(false);
      expect(screen.getByTestId("location")).toHaveTextContent(/^Now at \/lists$/);
    });

    it("still leads to its screen from one below it", async () => {
      const user = userEvent.setup();
      server.use(listById(makeList()));
      renderAt("/lists/list-1");
      vi.mocked(window.scrollTo).mockClear();

      await user.click(within(bar()).getByRole("link", { name: "Lists" }));

      await waitFor(() =>
        expect(screen.getByTestId("location")).toHaveTextContent(/^Now at \/lists$/),
      );
      expect(window.scrollTo).not.toHaveBeenCalledWith({ top: 0 });
    });

    it("still leads to its screen from the same one filtered", async () => {
      const user = userEvent.setup();
      renderAt("/?q=thalassa");
      vi.mocked(window.scrollTo).mockClear();

      await user.click(within(bar()).getByRole("link", { name: "Browse" }));

      await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^Now at \/$/));
      expect(window.scrollTo).not.toHaveBeenCalledWith({ top: 0 });
    });
  });

  it("comes back when anything in it takes focus", () => {
    renderWithProviders(<Layout />);
    scrollDown();

    act(() => within(bar()).getByRole("link", { name: "Browse" }).focus());

    expect(tucked()).toBe(false);
  });

  it("comes back on a tap on the pill", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Layout />);
    scrollDown();

    const pill = container.querySelector<HTMLElement>(".bottom-bar-pill");
    expect(pill).toHaveAttribute("aria-hidden", "true");
    expect(pill).toHaveAttribute("tabindex", "-1");
    await user.click(pill as HTMLElement);

    expect(tucked()).toBe(false);
  });

  describe("pill", () => {
    const pill = () => document.querySelector<HTMLElement>(".bottom-bar-pill");

    it("names the song being read", async () => {
      const { queryClient } = renderWithProviders(<Layout />, { route: "/songs/thalassa-platia" });
      const key = keys.song("thalassa-platia");
      queryClient.setQueryDefaults(key, { gcTime: Infinity });
      expect(queryClient.getQueryState(key)).toBeUndefined();
      act(() => {
        queryClient.setQueryData(key, makeSong({ title: "Θάλασσα Πλατιά" }));
      });
      await waitFor(() => expect(pill()).toHaveTextContent("Θάλασσα Πλατιά"));
    });

    it("names the list and the place in it for a song read from one", async () => {
      server.use(
        listById(catalogList(3)),
        http.get(`${API}/api/v1/songs/:id`, () =>
          HttpResponse.json(makeSong({ id: "song-2", slug: "frangosyriani" })),
        ),
      );
      renderWithProviders(<Layout />, { route: "/songs/frangosyriani?list=list-1" });

      await waitFor(() => expect(pill()).toHaveTextContent(/^Ρεμπέτικα\s*·\s*2 of 3$/));
    });

    it("names the screen anywhere else", () => {
      renderWithProviders(<Layout />, { route: "/profile" });

      expect(pill()).toHaveTextContent("Profile");
    });

    it.each([
      { route: "/people/x", role: "user" as const, entry: "Browse" },
      { route: "/admin", role: "admin" as const, entry: "Profile" },
    ])("names the tab it lights at $route", ({ route, role, entry }) => {
      renderWithProviders(<Layout />, { route, user: makeUser({ role }) });

      expect(lit(bar())).toEqual([entry]);
      expect(pill()).toHaveTextContent(entry);
    });

    it("lights no tab for a guest reading a song from a list", async () => {
      server.use(
        listById(catalogList(3)),
        http.get(`${API}/api/v1/songs/:id`, () =>
          HttpResponse.json(makeSong({ id: "song-2", slug: "frangosyriani" })),
        ),
      );
      renderWithProviders(<Layout />, { route: "/songs/frangosyriani?list=list-1", user: null });

      await waitFor(() => expect(pill()).toHaveTextContent(/^Ρεμπέτικα/));
      expect(lit(bar())).toEqual([]);
    });

    function observeTheBarAtOnce(): () => void {
      const setupStub = globalThis.ResizeObserver;
      globalThis.ResizeObserver = class {
        readonly callback: ResizeObserverCallback;
        constructor(callback: ResizeObserverCallback) {
          this.callback = callback;
        }
        observe(target: Element) {
          if (target.closest(".bottom-bar")) this.callback([], this as unknown as ResizeObserver);
        }
        unobserve() {}
        disconnect() {}
      };
      return () => {
        globalThis.ResizeObserver = setupStub;
      };
    }

    const measuredBar = () => {
      const measured = bar().closest<HTMLElement>(".bottom-bar");
      if (!measured) throw new Error("The bottom bar is missing.");
      return measured;
    };

    it("measures the shrink from the face to the bar", () => {
      const face = (element: HTMLElement) => element.classList.contains("bottom-bar-pill-face");
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
        this: HTMLElement,
      ) {
        return face(this) ? 120 : 360;
      });
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
        this: HTMLElement,
      ) {
        return face(this) ? 24 : 60;
      });
      const restore = observeTheBarAtOnce();
      try {
        renderWithProviders(<Layout />, { route: "/profile" });

        const measured = measuredBar();
        expect(Number(measured.style.getPropertyValue("--pill-sx"))).toBeCloseTo(1 / 3);
        expect(measured.style.getPropertyValue("--pill-sy")).toBe("0.4");
      } finally {
        restore();
      }
    });

    it("leaves the shrink alone while the bar is not laid out", () => {
      const restore = observeTheBarAtOnce();
      try {
        renderWithProviders(<Layout />, { route: "/profile" });

        const measured = measuredBar();
        expect(measured.style.getPropertyValue("--pill-sx")).toBe("");
      } finally {
        restore();
      }
    });
  });
});

describe("Search sheet", () => {
  const searchButton = () => within(bar()).getByRole("button", { name: "Search" });
  const box = () => screen.findByRole("combobox", { name: /search songs/i });

  const matches = [
    makeSong({ id: "song-2", slug: "to-tragoydi-tis-limnis", title: "Το Τραγούδι της Λίμνης" }),
  ];

  const renderShell = () =>
    renderWithProviders(
      <Layout>
        <CurrentAddress />
      </Layout>,
      { route: "/songs/thalassa-platia" },
    );

  it("opens full screen with the field focused", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(searchButton());

    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument();
    expect(modalIsOpen()).toBe(true);
    expect(await box()).toHaveFocus();
  });

  it("goes to the song chosen, and closes behind it", async () => {
    const user = userEvent.setup();
    server.use(http.get(`${API}/api/v1/songs`, () => HttpResponse.json(list(matches))));
    renderShell();

    await user.click(searchButton());
    await user.type(await box(), "λίμν");
    await user.click(await screen.findByRole("option", { name: /Λίμνης/ }));

    expect(screen.getByText("Now at /songs/to-tragoydi-tis-limnis")).toBeInTheDocument();
    expect(modalIsOpen()).toBe(false);
  });

  it("keeps the results up for a press elsewhere in the sheet", async () => {
    const user = userEvent.setup();
    server.use(http.get(`${API}/api/v1/songs`, () => HttpResponse.json(list(matches))));
    renderShell();

    await user.click(searchButton());
    await user.type(await box(), "λίμν");
    await screen.findByRole("listbox");
    fireEvent.pointerDown(screen.getByRole("heading", { name: "Search" }));

    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("closes on Escape, from the field too", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(searchButton());
    await user.type(await box(), "λίμν");
    await user.keyboard("{Escape}");

    expect(modalIsOpen()).toBe(false);
    await waitFor(() => expect(searchButton()).toHaveFocus());
  });

  it("goes to the catalog's own field on Browse, opening nothing", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Layout>
        <SearchField value="" onChange={() => {}} {...{ [CATALOG_SEARCH_ATTRIBUTE]: "" }} />
      </Layout>,
      { route: "/" },
    );
    scrollDown();

    await user.click(searchButton());

    expect(screen.getByRole("searchbox", { name: /search songs/i })).toHaveFocus();
    expect(modalIsOpen()).toBe(false);
    expect(document.documentElement).not.toHaveAttribute(CHROME_TUCKED_ATTRIBUTE);
  });
});

describe("StickyHeader", () => {
  const header = () => screen.getByText("Search").closest("header");
  const tucked = () => document.documentElement.hasAttribute(CHROME_TUCKED_ATTRIBUTE);
  const TUCKS = "max-md:chrome-follows max-md:chrome-slides-up";

  it("gets out of the way on the way down, and only on a phone", () => {
    render(<StickyHeader>Search</StickyHeader>);
    expect(header()).toHaveClass("sticky-bar", TUCKS);
    expect(tucked()).toBe(false);

    scrollDown();

    expect(tucked()).toBe(true);
  });

  it("comes back on the way up", () => {
    render(<StickyHeader>Search</StickyHeader>);

    scrollDown();
    scrollUp();

    expect(tucked()).toBe(false);
  });

  it("follows the scroll", () => {
    render(<StickyHeader>Search</StickyHeader>);
    const progress = () => header()?.style.getPropertyValue(CHROME_PROGRESS_PROPERTY);

    scrollToY(20);
    expect(progress()).toBe("0.5");
    expect(header()).toHaveAttribute(CHROME_SCRUBBING_ATTRIBUTE);

    scrollToY(0);
    expect(progress()).toBe("0");
  });

  it("stays put while it is pinned", () => {
    render(
      <>
        <StickyHeader pinned>Search</StickyHeader>
        <StickyHeader>Tools</StickyHeader>
      </>,
    );

    expect(header()).toHaveClass("sticky-bar");
    for (const name of TUCKS.split(" ")) expect(header()).not.toHaveClass(name);
    scrollToY(20);
    expect(
      screen.getByText("Tools").closest("header")?.style.getPropertyValue(CHROME_PROGRESS_PROPERTY),
    ).toBe("0.5");
    expect(header()?.style.getPropertyValue(CHROME_PROGRESS_PROPERTY)).toBe("");
  });

  it("lets go of the progress once it is pinned", () => {
    const { rerender } = render(<StickyHeader>Search</StickyHeader>);
    scrollToY(20);
    expect(header()).toHaveAttribute(CHROME_SCRUBBING_ATTRIBUTE);

    rerender(<StickyHeader pinned>Search</StickyHeader>);

    expect(header()?.style.getPropertyValue(CHROME_PROGRESS_PROPERTY)).toBe("");
    expect(header()).not.toHaveAttribute(CHROME_SCRUBBING_ATTRIBUTE);
  });

  it("takes the attribute away with the last bar", () => {
    const { unmount } = render(<StickyHeader>Search</StickyHeader>);
    scrollDown();
    expect(tucked()).toBe(true);

    unmount();

    expect(tucked()).toBe(false);
  });

  it("moves with the bottom bar", () => {
    renderWithProviders(
      <Layout>
        <StickyHeader>Tools</StickyHeader>
      </Layout>,
    );

    scrollDown();

    expect(screen.getByText("Tools").closest("header")).toHaveClass(TUCKS);
    expect(tucked()).toBe(true);
  });

  it("renders nothing for a tuck", () => {
    const commits = vi.fn();
    renderWithProviders(
      <Profiler id="shell" onRender={commits}>
        <Layout>
          <StickyHeader>Tools</StickyHeader>
        </Layout>
      </Profiler>,
    );
    commits.mockClear();

    scrollDown();
    expect(tucked()).toBe(true);
    scrollUp();
    expect(tucked()).toBe(false);

    expect(commits).not.toHaveBeenCalled();
  });

  it("publishes its height for the root's scroll padding, and withdraws it", () => {
    class AnsweringResizeObserver {
      private readonly callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe() {
        this.callback([], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    }
    const suiteObserver = globalThis.ResizeObserver;
    vi.stubGlobal("ResizeObserver", AnsweringResizeObserver);
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(57);
    const published = () =>
      document.documentElement.style.getPropertyValue("--sticky-header-height");

    try {
      const { unmount } = render(<StickyHeader>Search</StickyHeader>);

      expect(published()).toBe("57px");
      expect(header()).toHaveAttribute("data-sticky-header");

      unmount();

      expect(published()).toBe("");
    } finally {
      height.mockRestore();
      vi.stubGlobal("ResizeObserver", suiteObserver);
    }
  });
});
