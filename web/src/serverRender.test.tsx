import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { keys } from "@/api/hooks";
import { AuthProvider } from "@/auth/AuthProvider";
import { getAccessToken } from "@/auth/session";
import { DEFAULT_FONT_SIZE, storeFontSize, storedFontSize } from "@/lib/fontSize";
import { storeTheme, storedTheme } from "@/lib/theme";
import { makeSong, makeUser } from "@/test/handlers";
import { testQueryClient } from "@/test/providers";
import { TestProviders } from "@/test/TestProviders";
import { TestApp } from "@/test/app";

const sdk = vi.hoisted(() => ({ built: 0 }));
vi.mock("@prelude.so/js-sdk/session", () => ({
  PrldSessionClient: class {
    constructor() {
      sdk.built += 1;
      if (typeof window === "undefined") {
        throw new Error("@prelude.so/js-sdk must be used in a browser-like environment");
      }
    }
  },
}));

describe("rendering without a browser", () => {
  it("has no window, storage or document to fall back on", () => {
    expect(typeof globalThis.window).toBe("undefined");
    expect(typeof globalThis.localStorage).toBe("undefined");
    expect(typeof globalThis.document).toBe("undefined");
  });

  it("reads the theme as unthemed and records one without complaint", () => {
    expect(storedTheme()).toBe("system");
    expect(() => storeTheme("dark")).not.toThrow();
  });

  it("reads the reader's font size as the default, and records one without complaint", () => {
    expect(storedFontSize()).toBe(DEFAULT_FONT_SIZE);
    expect(() => storeFontSize(2)).not.toThrow();
  });

  it("imports the session without building the SDK, and answers as a guest", async () => {
    expect(await getAccessToken()).toBeNull();
    expect(sdk.built).toBe(0);
  });

  const song = makeSong();

  it.each([
    { screen: "the catalog and its shell", route: "/" },
    { screen: "a song page", route: `/songs/${song.slug}` },
    { screen: "the profile", route: "/profile" },
  ])("renders $screen", ({ route }) => {
    const client = testQueryClient();
    client.setQueryData(keys.song(song.slug), song);

    const html = renderToString(
      <TestProviders queryClient={client} route={route} user={makeUser()}>
        <TestApp />
      </TestProviders>,
    );

    expect(html).toContain("Songfolio</span></a>");
  });

  it("renders the real auth provider as a guest", () => {
    const html = renderToString(
      <TestProviders route="/">
        <AuthProvider>
          <TestApp />
        </AuthProvider>
      </TestProviders>,
    );

    expect(html).toContain("Sign in");
    expect(sdk.built).toBe(0);
  });
});
