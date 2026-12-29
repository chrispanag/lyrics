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

export function AuthProvider({ children }: { children: ReactNode }) {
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
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useLayoutEffect(() => {
    if (!external) setUser(storedUser());
    document.documentElement.removeAttribute(SESSION_ATTRIBUTE);
  }, [external]);
  const queryClient = useQueryClient();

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

  useEffect(() => {
    setUnauthorizedHandler(() => {
      storeUser(null);
      setUser(null);
      queryClient.clear();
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

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const expected = external ? storedUser()?.id : undefined;
      const waitForProfile = external && (!mayHaveSession() || (!expected && !restored));
      const token = waitForProfile ? null : await getAccessToken(external).catch(() => null);
      if (cancelled) return;

      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }

      const profile = await loadProfile();
      if (cancelled) return;

      setUser(expected && profile?.id !== expected ? null : profile);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [external, restored, loadProfile]);

  useEffect(() => {
    if (!loading && (user || !mayHaveSession())) storeUser(user);
  }, [loading, user]);

  const owner = !loading && user?.email_verified_at && user.id;
  useEffect(() => {
    if (!owner || !navigator.serviceWorker) return;
    const controller = new AbortController();
    void import("../../public/list-cache.js")
      .then(({ watchLists }) => watchLists(owner, queryClient, apiFetch, controller.signal))
      .catch(() => {});
    return () => controller.abort();
  }, [owner, queryClient]);

  const completeSignIn = useCallback(
    async (email?: string) => {
      const previous = storedUser();
      if (previous && previous.email.toLowerCase() !== email?.trim().toLowerCase()) storeUser(null);
      markSession(true);
      await (await sessionClient()).invalidateCache();

      const profile = await loadProfile();
      setUser(profile);
      if (!profile) throw namedError(PROFILE_LOAD_ERROR, "Could not load the signed-in profile.");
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
      await apiFetch<User>("/api/v1/auth/register", {
        method: "POST",
        anonymous: true,
        body: {
          email,
          password,
          display_name: displayName?.trim() ? displayName.trim() : null,
        },
      });
      await login(email, password);
    },
    [login],
  );

  const logout = useCallback(async () => {
    try {
      await (await sessionClient()).logout();
    } finally {
      markSession(false);
      setUser(null);
      queryClient.clear();
      challenges.current = {};
    }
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
