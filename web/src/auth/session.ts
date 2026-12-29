import type { PrldSessionClient } from "@prelude.so/js-sdk/session";

import { setTokenProvider } from "@/api/client";
import { hasStoredUser } from "./storedUser";

const APP_ID = process.env.NEXT_PUBLIC_PRELUDE_APP_ID ?? "";
const SDK_KEY = process.env.NEXT_PUBLIC_PRELUDE_SDK_KEY ?? "";

const SESSION_DOMAIN =
  (process.env.NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN ?? "").trim() || `${APP_ID}.session.prelude.dev`;

export const OTP_LOGIN_CONFIG_ID = (
  process.env.NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID ?? ""
).trim();

export const SESSION_HINT = "lyrics:session";

let unstoredSession = false;

export function markSession(open: boolean): void {
  unstoredSession = false;
  try {
    if (open) localStorage.setItem(SESSION_HINT, "");
    else localStorage.removeItem(SESSION_HINT);
  } catch {
    unstoredSession = open;
  }
}

export function mayHaveSession(): boolean {
  if (unstoredSession) return true;
  try {
    return localStorage.getItem(SESSION_HINT) !== null;
  } catch {
    return true;
  }
}

if (typeof window !== "undefined" && hasStoredUser()) markSession(true);

let client: Promise<PrldSessionClient> | undefined;

const loadSdk = () => import("./sdk");

if (typeof window !== "undefined" && mayHaveSession()) {
  loadSdk().catch(() => {});
}

export function sessionClient(): Promise<PrldSessionClient> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("The Prelude session client is browser-only; a server render is a guest."),
    );
  }
  client ??= loadSdk()
    .then(
      ({ PrldSessionClient }) =>
        new PrldSessionClient({
          domain: SESSION_DOMAIN,
          ...(SDK_KEY ? { sdkKey: SDK_KEY } : {}),
        }),
    )
    .catch((error: unknown) => {
      client = undefined;
      throw error;
    });
  return client;
}

export async function getAccessToken(forceRefresh?: boolean): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (!mayHaveSession()) return null;

  const sdk = await sessionClient();
  try {
    if (forceRefresh) {
      await sdk.invalidateCache();
    }
    const { user: session } = await sdk.refresh();
    if (!session) markSession(false);
    return session?.accessToken ?? null;
  } catch (error) {
    if (error instanceof Error && error.name === "UnauthorizedError") markSession(false);
    return null;
  }
}

setTokenProvider(getAccessToken);
