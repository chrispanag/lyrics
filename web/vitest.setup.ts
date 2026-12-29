import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, vi } from "vitest";

import { installDialogStub } from "./src/test/dialog";
import { StubIntersectionObserver } from "./src/test/intersection";
import { installPopoverStub } from "./src/test/popover";
import { server } from "./src/test/server";

const inBrowser = typeof window !== "undefined";

beforeAll(() => {
  if (inBrowser) {
    vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    window.scrollTo = vi.fn();
    Element.prototype.scrollTo = vi.fn();
    installDialogStub();
    installPopoverStub();
  }

  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  if (inBrowser) {
    cleanup();
    localStorage.clear();
    document.documentElement.removeAttribute("data-lyrics-size");
  }
  server.resetHandlers();
});

afterAll(() => server.close());
