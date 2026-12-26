import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";

import { apiFetch, setUnauthorizedHandler } from "@/api/client";
import {
  AuthContext,
  UserContext,
  PASSWORD_CHANGE_UNAVAILABLE_ERROR,
  PROFILE_LOAD_ERROR,
  RESET_UNCONFIGURED_ERROR,
  namedError,
  type AuthContextValue,
} from "./context";
import {
  OTP_LOGIN_CONFIG_ID,
  SESSION_HINT,
  getAccessToken,
  markSession,
  mayHaveSession,
  sessionClient,
} from "./session";
import { PROFILE_KEY, SESSION_ATTRIBUTE, storeUser, storedUser } from "./storedUser";
import type { User } from "@/lib/types";

/**
 * The step-up scope that proves an address. Must match the Prelude application
 * config and `EmailVerifyScope` (Go).
 */
const EMAIL_VERIFY_SCOPE = "email:verify";

/**
 * Prelude's reserved scope for writing a password. One config entry serves both
 * reset and change-password, so it is set for the stricter (a code); see
 * CLAUDE.md, "Password reset".
 */
const PASSWORD_WRITE_SCOPE = "prld:pwd:write";

/**
 * Drives the Prelude session and exposes the local user. The session client
 * lives in `./session`, outside React, so a token exists before the first effect.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  // Remount the entire account tree so draft state and in-flight profile
  // reads from the old session cannot repopulate the new one.
  const [{ generation, restored }, setSession] = useState({ generation: 0, restored: false });
  const reset = useCallback((restored: boolean) => {
    setSession(({ generation }) => ({ generation: generation + 1, restored }));
  }, []);
  return (
    <Session key={generation} external={generation > 0} restored={restored} reset={reset}>
      {children}
    </Session>
  );
}

function Session({
  children,
  external,
  restored,
  reset,
}: {
  children: ReactNode;
  external: boolean;
  restored: boolean;
  reset: (restored: boolean) => void;
}) {
  // A guest, as a server renders, until the last session's snapshot
  // (./storedUser) is taken before the first paint: a refresh flashes no guest
  // chrome. `loading` still means nothing is known; every redirect reads it.
  // Inline rather than `useStoredState`: the compiler lint cannot see that
  // hook's setter as stable, and every callback below calls this one.
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useLayoutEffect(() => {
    // biome-ignore lint/nursery/useReactCompiler: read once before paint, for the reason above.
    if (!external) setUser(storedUser());
    // React draws the right chrome from here; the boot script's hint would keep
    // Sign in hidden from a reader who signs out.
    document.documentElement.removeAttribute(SESSION_ATTRIBUTE);
  }, [external]);
  const queryClient = useQueryClient();

  // The open challenge per scope. Keyed by scope so no flow can reuse another's
  // challenge; reusing its own keeps a remount from retiring the emailed code.
  const challenges = useRef<Record<string, string | null>>({});

  const loadProfile = useCallback(async (): Promise<User | null> => {
    try {
      return await apiFetch<User>("/api/v1/me");
    } catch {
      return null;
    }
  }, []);

  const reload = useCallback(
    async (next?: User) => {
      setUser(next ?? (await loadProfile()));
    },
    [loadProfile],
  );

  // The token provider is registered by `./session` at import time, never
  // here. This handler needs React state, and no 401 can arrive before effects.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      storeUser(null);
      setUser(null);
      // Same cleanup as `logout`: otherwise the next user sees the last one's
      // cached lists while refetching.
      queryClient.clear();
      // A leftover challenge would show the next user a code form for a code
      // nobody sent them.
      challenges.current = {};
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  useEffect(() => {
    const checkAccount = (fromHistory: boolean) => {
      const current = mayHaveSession() ? storedUser()?.id : undefined;
      if (current === user?.id && !loading) return;
      queryClient.clear();
      reset(fromHistory);
    };
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key === SESSION_HINT || event.key === PROFILE_KEY)
        checkAccount(false);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) checkAccount(true);
    };
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [loading, user, queryClient, reset]);

  // Restore an existing session on first paint.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      // During an account switch the old snapshot can disappear before
      // the new one arrives. Wait for the new profile event in that gap.
      const expected = external ? storedUser()?.id : undefined;
      // A history restore can have a valid cookie but no writable storage.
      const waitForProfile = external && (!mayHaveSession() || (!expected && !restored));
      // An SDK load failure must still settle the guards.
      const token = waitForProfile ? null : await getAccessToken(external).catch(() => null);
      if (cancelled) return;

      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }

      const profile = await loadProfile();
      if (cancelled) return;

      // Never restore a cached token for a different account.
      setUser(expected && profile?.id !== expected ? null : profile);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [external, restored, loadProfile]);

  // Initial guest rendering must not clear the previous account before
  // session restoration. Never sync from the speculative stored profile.
  useEffect(() => {
    // A transient token or profile failure leaves the session hint intact.
    // Keep the offline copy without granting access to the online app.
    if (!loading && (user || !mayHaveSession())) storeUser(user);
  }, [loading, user]);

  const owner = !loading && user?.email_verified_at && user.id;
  useEffect(() => {
    if (!owner || !navigator.serviceWorker) return;
    const controller = new AbortController();
    void import("../../public/list-cache.js")
      .then(({ watchLists }) => watchLists(owner, queryClient, apiFetch, controller.signal))
      .catch(() => {}); // Offline support must not block an online session.
    return () => controller.abort();
  }, [owner, queryClient]);

  // Everything after Prelude mints a session, whichever credential opened it
  // (password reset's code included); skipping a step leaves it half signed in.
  const completeSignIn = useCallback(
    async (email?: string) => {
      // A new session must never unlock another reader's offline snapshot.
      const previous = storedUser();
      if (previous && previous.email.toLowerCase() !== email?.trim().toLowerCase()) storeUser(null);
      // Before the profile load, whose token would otherwise be answered as a guest's.
      markSession(true);
      // The cache still holds the signed-out state until it is dropped.
      await (await sessionClient()).invalidateCache();

      const profile = await loadProfile();
      setUser(profile);
      if (!profile) throw namedError(PROFILE_LOAD_ERROR, "Could not load the signed-in profile.");
      // Cached responses were fetched as a guest and may now differ.
      await queryClient.invalidateQueries();
    },
    [loadProfile, queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      await (await sessionClient()).loginWithPassword({ identifier: email, password });
      await completeSignIn(email);
    },
    [completeSignIn],
  );

  const register = useCallback(
    async ({
      email,
      password,
      displayName,
    }: {
      email: string;
      password: string;
      displayName?: string;
    }) => {
      // Our API creates the Prelude account; the SDK cannot.
      await apiFetch<User>("/api/v1/auth/register", {
        method: "POST",
        anonymous: true,
        body: {
          email,
          password,
          display_name: displayName?.trim() ? displayName.trim() : null,
        },
      });
      // Signed in but unverified: the server refuses most routes until the code.
      await login(email, password);
    },
    [login],
  );

  // Tells our API to read the granted scope off the token and mark the account
  // verified.
  const recordVerification = useCallback(async () => {
    // Forced refresh: a cached token may predate the grant and get a 403.
    await getAccessToken(true);
    setUser(await apiFetch<User>("/api/v1/auth/verify-email", { method: "POST" }));
  }, []);

  /**
   * Requests a step-up for a scope and has Prelude send the code it asks for.
   *
   * Remembers the challenge under its scope. `continue` (granted outright,
   * nothing emailed) is returned for each caller to interpret; `block` throws.
   */
  const openStepUp = useCallback(async (scope: string) => {
    // Local to this call, so a leftover id in the record cannot stand in for a
    // challenge this call never got. An object, since TypeScript infers a `let`
    // assigned only in a callback as `never`.
    const opened: { id: string | null } = { id: null };

    const sdk = await sessionClient();
    const { status } = await sdk.requestStepUp({
      scope,
      onChallenge: (info) => {
        opened.id = info.challengeId;
      },
    });

    if (status === "continue") {
      // Nothing to answer, so nothing may be left claiming otherwise.
      challenges.current[scope] = null;
      return status;
    }
    if (status === "block") {
      throw new Error(`Prelude refused the "${scope}" step-up.`);
    }
    if (!opened.id) {
      throw new Error(`Prelude opened no "${scope}" challenge.`);
    }

    challenges.current[scope] = opened.id;
    await sdk.startOTP({ challengeId: opened.id });
    return status;
  }, []);

  const startEmailVerification = useCallback(async () => {
    // A second challenge would retire the code already in the inbox.
    if (challenges.current[EMAIL_VERIFY_SCOPE]) return;

    // Granted outright: nothing to type, so record it now.
    if ((await openStepUp(EMAIL_VERIFY_SCOPE)) === "continue") {
      await recordVerification();
    }
  }, [openStepUp, recordVerification]);

  /**
   * Sends the code for a scope again, opening a fresh challenge when there is
   * none or the retry fails (an expired challenge can never be retried).
   */
  const resendCode = useCallback(async (scope: string, open: () => Promise<void>) => {
    const challengeId = challenges.current[scope];
    if (challengeId) {
      try {
        // Without an ID Prelude retries whichever flow started last.
        await (await sessionClient()).retryOTP({ challengeId });
        return;
      } catch (caught) {
        // Logged: a Prelude outage looks identical from here.
        console.error(`The "${scope}" code could not be resent:`, caught);
        challenges.current[scope] = null;
      }
    }
    await open();
  }, []);

  const resendVerificationCode = useCallback(
    () => resendCode(EMAIL_VERIFY_SCOPE, startEmailVerification),
    [resendCode, startEmailVerification],
  );

  const verifyEmail = useCallback(
    async (code: string) => {
      const challengeId = challenges.current[EMAIL_VERIFY_SCOPE];
      if (!challengeId) {
        throw new Error("No verification is in progress.");
      }
      // A wrong code throws here. On success the SDK refreshes the session.
      await (await sessionClient()).checkOTP({ code, challengeId });
      challenges.current[EMAIL_VERIFY_SCOPE] = null;
      await recordVerification();
    },
    [recordVerification],
  );

  // Declared before confirmPasswordResetCode, whose dependency array reads it.
  const logout = useCallback(async () => {
    try {
      await (await sessionClient()).logout();
    } finally {
      // Clear local state even if the revocation call failed.
      markSession(false);
      setUser(null);
      queryClient.clear();
      // Every scope's challenge: a leftover would show the next user a code
      // form for a code nobody sent them.
      challenges.current = {};
    }
    // biome-ignore lint/nursery/useReactCompiler: the list is complete; everything else read is a state setter or a ref.
  }, [queryClient]);

  // The emailed code is a login (Prelude has no anonymous step-up); the write
  // is authorized by a step-up on the session it opens. See CLAUDE.md,
  // "Password reset".
  const startPasswordReset = useCallback(async (email: string) => {
    if (!OTP_LOGIN_CONFIG_ID) {
      // Named so the screen reports misconfiguration, not a Prelude outage.
      throw namedError(
        RESET_UNCONFIGURED_ERROR,
        "Password reset is unconfigured: NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID is empty.",
      );
    }
    // Drop any challenge a previous attempt ("Start over") left open.
    challenges.current[PASSWORD_WRITE_SCOPE] = null;

    await (await sessionClient()).startOTP({
      identifier: { type: "email_address", value: email },
      loginConfigId: OTP_LOGIN_CONFIG_ID,
    });
  }, []);

  const resendPasswordResetCode = useCallback(async () => {
    await (await sessionClient()).retryOTP();
  }, []);

  const confirmPasswordResetCode = useCallback(
    async (code: string) => {
      const sdk = await sessionClient();
      // A wrong code throws here as a typed SDK error.
      await sdk.checkOTP({ code });

      // From here the visitor is signed in and the code is spent, so any
      // failure below ends the session; the recovery is "Start over".
      try {
        await completeSignIn();

        if ((await openStepUp(PASSWORD_WRITE_SCOPE)) === "review") {
          // A second code was emailed (the shared config demands one);
          // `confirmPasswordWriteCode` answers it.
          return { secondCodeSent: true };
        }

        // Granted outright refreshes nothing; canChangePassword forces the
        // refresh, or the write 403s with nothing wrong with the password.
        if (!(await sdk.canChangePassword())) {
          throw new Error("The session did not receive permission to change the password.");
        }
        return { secondCodeSent: false };
      } catch (caught) {
        // Its own try, so a failed revocation cannot replace the cause.
        try {
          await logout();
        } catch {
          /* already failing; the original cause is the one worth reporting */
        }
        throw caught;
      }
    },
    [completeSignIn, logout, openStepUp],
  );

  const startPasswordChange = useCallback(async () => {
    // A second challenge would retire the code already in the inbox.
    if (challenges.current[PASSWORD_WRITE_SCOPE]) return;

    if ((await openStepUp(PASSWORD_WRITE_SCOPE)) === "continue") {
      // Refused: with no code, nothing proves more than the session (which a
      // thief would also have).
      throw namedError(
        PASSWORD_CHANGE_UNAVAILABLE_ERROR,
        `Prelude granted "${PASSWORD_WRITE_SCOPE}" with no challenge, so nothing re-proves the account.`,
      );
    }
  }, [openStepUp]);

  const confirmPasswordWriteCode = useCallback(async (code: string) => {
    const challengeId = challenges.current[PASSWORD_WRITE_SCOPE];
    if (!challengeId) {
      throw new Error("No password change is in progress.");
    }

    const sdk = await sessionClient();
    // Cleared after the check: a wrong code leaves the challenge open to retry.
    await sdk.checkOTP({ code, challengeId });
    challenges.current[PASSWORD_WRITE_SCOPE] = null;

    // Checked on a fresh token so a missing grant fails here, nameably, rather
    // than as a rejected password a step later.
    if (!(await sdk.canChangePassword())) {
      throw new Error("The session did not receive permission to change the password.");
    }
  }, []);

  const resendPasswordWriteCode = useCallback(
    () => resendCode(PASSWORD_WRITE_SCOPE, startPasswordChange),
    [resendCode, startPasswordChange],
  );

  const changePassword = useCallback(async (password: string) => {
    await (await sessionClient()).changePassword(password);
    // Nothing local to reload: the password lives in Prelude.
  }, []);

  const signOutOtherDevices = useCallback(async () => {
    await (await sessionClient()).revokeSessions("others");
  }, []);

  const validatePassword = useCallback(async (password: string) => {
    try {
      const result = await (await sessionClient()).validatePassword(password);
      const failures = (result?.results ?? []).filter((rule) => !rule.valid);
      return { valid: result?.valid ?? true, failures };
    } catch {
      // Rules unavailable: let the server judge.
      return { valid: true, failures: [] };
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      register,
      login,
      logout,
      reload,
      validatePassword,
      startEmailVerification,
      verifyEmail,
      resendVerificationCode,
      startPasswordReset,
      resendPasswordResetCode,
      confirmPasswordResetCode,
      startPasswordChange,
      confirmPasswordWriteCode,
      resendPasswordWriteCode,
      changePassword,
      signOutOtherDevices,
    }),
    [
      user,
      loading,
      register,
      login,
      logout,
      reload,
      validatePassword,
      startEmailVerification,
      verifyEmail,
      resendVerificationCode,
      startPasswordReset,
      resendPasswordResetCode,
      confirmPasswordResetCode,
      startPasswordChange,
      confirmPasswordWriteCode,
      resendPasswordWriteCode,
      changePassword,
      signOutOtherDevices,
    ],
  );

  return (
    <AuthContext value={value}>
      <UserContext value={user}>{children}</UserContext>
    </AuthContext>
  );
}
