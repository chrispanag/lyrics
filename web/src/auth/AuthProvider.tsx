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
  RESET_UNCONFIGURED_ERROR,
  namedError,
  type AuthContextValue,
} from "./context";
import {
  OTP_LOGIN_CONFIG_ID,
  getAccessToken,
  markSession,
  mayHaveSession,
  sessionClient,
} from "./session";
import { SESSION_ATTRIBUTE, storeUser, storedUser } from "./storedUser";
import type { User } from "@/lib/types";

const EMAIL_VERIFY_SCOPE = "email:verify";

const PASSWORD_WRITE_SCOPE = "prld:pwd:write";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useLayoutEffect(() => {
    setUser(storedUser());
    document.documentElement.removeAttribute(SESSION_ATTRIBUTE);
  }, []);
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
    let cancelled = false;

    void (async () => {
      const token = await getAccessToken();
      if (cancelled) return;

      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }

      const profile = await loadProfile();
      if (cancelled) return;

      setUser(profile);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [loadProfile]);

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

  const completeSignIn = useCallback(async () => {
    markSession(true);
    await (await sessionClient()).invalidateCache();

    const profile = await loadProfile();
    setUser(profile);
    if (!profile) storeUser(null);
    await queryClient.invalidateQueries();
  }, [loadProfile, queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      await (await sessionClient()).loginWithPassword({ identifier: email, password });
      await completeSignIn();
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

  const recordVerification = useCallback(async () => {
    await getAccessToken(true);
    setUser(await apiFetch<User>("/api/v1/auth/verify-email", { method: "POST" }));
  }, []);

  const openStepUp = useCallback(async (scope: string) => {
    const opened: { id: string | null } = { id: null };

    const sdk = await sessionClient();
    const { status } = await sdk.requestStepUp({
      scope,
      onChallenge: (info) => {
        opened.id = info.challengeId;
      },
    });

    if (status === "continue") {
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
    if (challenges.current[EMAIL_VERIFY_SCOPE]) return;

    if ((await openStepUp(EMAIL_VERIFY_SCOPE)) === "continue") {
      await recordVerification();
    }
  }, [openStepUp, recordVerification]);

  const resendCode = useCallback(async (scope: string, open: () => Promise<void>) => {
    const challengeId = challenges.current[scope];
    if (challengeId) {
      try {
        await (await sessionClient()).retryOTP({ challengeId });
        return;
      } catch (caught) {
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
      await (await sessionClient()).checkOTP({ code, challengeId });
      challenges.current[EMAIL_VERIFY_SCOPE] = null;
      await recordVerification();
    },
    [recordVerification],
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

  const startPasswordReset = useCallback(async (email: string) => {
    if (!OTP_LOGIN_CONFIG_ID) {
      throw namedError(
        RESET_UNCONFIGURED_ERROR,
        "Password reset is unconfigured: NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID is empty.",
      );
    }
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
      await sdk.checkOTP({ code });

      try {
        await completeSignIn();

        if ((await openStepUp(PASSWORD_WRITE_SCOPE)) === "review") {
          return { secondCodeSent: true };
        }

        if (!(await sdk.canChangePassword())) {
          throw new Error("The session did not receive permission to change the password.");
        }
        return { secondCodeSent: false };
      } catch (caught) {
        try {
          await logout();
        } catch {}
        throw caught;
      }
    },
    [completeSignIn, logout, openStepUp],
  );

  const startPasswordChange = useCallback(async () => {
    if (challenges.current[PASSWORD_WRITE_SCOPE]) return;

    if ((await openStepUp(PASSWORD_WRITE_SCOPE)) === "continue") {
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
    await sdk.checkOTP({ code, challengeId });
    challenges.current[PASSWORD_WRITE_SCOPE] = null;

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
