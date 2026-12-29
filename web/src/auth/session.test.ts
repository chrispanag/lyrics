import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch, setTokenProvider } from "@/api/client";
import { API, makeUser } from "@/test/handlers";
import { server } from "@/test/server";
import { storeUser } from "./storedUser";

const sdk = vi.hoisted(() => ({ built: 0, failNext: false, refreshes: 0 }));

vi.mock("@prelude.so/js-sdk/session", () => ({
  PrldSessionClient: class {
    constructor() {
      sdk.built += 1;
      if (sdk.failNext) {
        sdk.failNext = false;
        throw new Error("construction failed");
      }
    }
    invalidated = 0;
    async invalidateCache() {
      this.invalidated += 1;
    }
    async refresh() {
      sdk.refreshes += 1;
      return { user: { accessToken: `token-${this.invalidated}` } };
    }
  },
}));

const HINT = "lyrics:session";

function unauthorized(): Error {
  const error = new Error("Unauthorized");
  error.name = "UnauthorizedError";
  return error;
}

beforeEach(() => {
  localStorage.setItem(HINT, "");
  sdk.refreshes = 0;
});

afterEach(() => {
  setTokenProvider(async () => null);
});

describe("auth/session", () => {
  it("registers the token provider at import time", async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get(`${API}/api/v1/me`, ({ request }) => {
        seen.push(request.headers.get("Authorization"));
        return HttpResponse.json({ id: "user-1" });
      }),
    );

    await apiFetch("/api/v1/me");
    expect(seen).toEqual([null]);

    await import("./session");
    expect(sdk.built).toBe(0);

    await apiFetch("/api/v1/me");
    expect(seen).toEqual([null, "Bearer token-0"]);
  });

  it("builds one SDK client however often it is asked for", async () => {
    const { sessionClient } = await import("./session");

    expect(await sessionClient()).toBe(await sessionClient());
  });

  it("drops the SDK's cached token before a forced refresh", async () => {
    const { getAccessToken } = await import("./session");

    expect(await getAccessToken()).toBe("token-0");
    expect(await getAccessToken(true)).toBe("token-1");
  });

  it("builds the client again after a failed construction", async () => {
    vi.resetModules();
    const { sessionClient } = await import("./session");
    sdk.failNext = true;

    await expect(sessionClient()).rejects.toThrow("construction failed");
    await expect(sessionClient()).resolves.toBeDefined();
  });

  it("fails the token rather than reporting no session when the SDK cannot load", async () => {
    vi.resetModules();
    const { getAccessToken } = await import("./session");
    sdk.failNext = true;

    await expect(getAccessToken()).rejects.toThrow("construction failed");
    expect(await getAccessToken()).toBe("token-0");
  });

  it("reports no token rather than throwing when there is no session", async () => {
    const { getAccessToken, sessionClient } = await import("./session");
    vi.spyOn(await sessionClient(), "refresh").mockRejectedValueOnce(new Error("no session"));

    expect(await getAccessToken()).toBeNull();
  });

  it("answers a guest without asking the session domain", async () => {
    const { getAccessToken } = await import("./session");
    localStorage.removeItem(HINT);

    expect(await getAccessToken()).toBeNull();
    expect(await getAccessToken(true)).toBeNull();
    expect(sdk.refreshes).toBe(0);
  });

  it("forgets the session once the session domain refuses it", async () => {
    const { getAccessToken, sessionClient } = await import("./session");
    vi.spyOn(await sessionClient(), "refresh").mockRejectedValueOnce(unauthorized());

    expect(await getAccessToken()).toBeNull();
    expect(localStorage.getItem(HINT)).toBeNull();
  });

  it("keeps the session through a failure that is not a refusal", async () => {
    const { getAccessToken, sessionClient } = await import("./session");
    vi.spyOn(await sessionClient(), "refresh").mockRejectedValueOnce(new TypeError("offline"));

    expect(await getAccessToken()).toBeNull();
    expect(await getAccessToken()).not.toBeNull();
  });

  it("takes a profile snapshot as a session to restore", async () => {
    vi.resetModules();
    localStorage.removeItem(HINT);
    storeUser(makeUser());

    const { getAccessToken } = await import("./session");

    expect(await getAccessToken()).not.toBeNull();
  });

  it("keeps a session it could not record", async () => {
    const { getAccessToken, markSession } = await import("./session");
    localStorage.removeItem(HINT);
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    markSession(true);
    setItem.mockRestore();

    expect(await getAccessToken()).not.toBeNull();
    markSession(false);
  });

  it("records a session opened and closed", async () => {
    const { markSession } = await import("./session");

    markSession(false);
    expect(localStorage.getItem(HINT)).toBeNull();
    markSession(true);
    expect(localStorage.getItem(HINT)).not.toBeNull();
  });

  it("loads the SDK for a new guest only when authentication starts", async () => {
    localStorage.removeItem(HINT);
    vi.resetModules();
    const load = vi.fn(() => ({ PrldSessionClient: class {} }));
    vi.doMock("@prelude.so/js-sdk/session", load);
    try {
      const { getAccessToken, sessionClient } = await import("./session");
      await getAccessToken();
      await vi.dynamicImportSettled();
      expect(load).not.toHaveBeenCalled();

      await sessionClient();
      expect(load).toHaveBeenCalledOnce();
    } finally {
      vi.doUnmock("@prelude.so/js-sdk/session");
      vi.resetModules();
    }
  });
});
