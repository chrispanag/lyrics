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
  PROFILE_LOAD_ERROR,
  namedError,
  type AuthContextValue,
} from "./context";
import {
  SESSION_HINT,
  getAccessToken,
  markSession,
  mayHaveSession,
  sessionClient,
} from "./session";
import { PROFILE_KEY, SESSION_ATTRIBUTE, storeUser, storedUser } from "./storedUser";
import type { User } from "@/lib/types";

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

  const codes = useMemo(() => {
    const load = async () => {
      const { accountActions } = await import("./accountActions");
      return accountActions(challenges, setUser, completeSignIn, logout);
    };
    return {
      startEmailVerification: async () => (await load()).startEmailVerification(),
      verifyEmail: async (code: string) => (await load()).verifyEmail(code),
      resendVerificationCode: async () => (await load()).resendVerificationCode(),
      startPasswordReset: async (email: string) => (await load()).startPasswordReset(email),
      resendPasswordResetCode: async () => (await load()).resendPasswordResetCode(),
      confirmPasswordResetCode: async (code: string) =>
        (await load()).confirmPasswordResetCode(code),
      startPasswordChange: async () => (await load()).startPasswordChange(),
      confirmPasswordWriteCode: async (code: string) =>
        (await load()).confirmPasswordWriteCode(code),
      resendPasswordWriteCode: async () => (await load()).resendPasswordWriteCode(),
    };
  }, [completeSignIn, logout]);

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
      ...codes,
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
      codes,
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
