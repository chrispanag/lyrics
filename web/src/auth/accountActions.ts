import { apiFetch } from "@/api/client";
import type { User } from "@/lib/types";
import { PASSWORD_CHANGE_UNAVAILABLE_ERROR, RESET_UNCONFIGURED_ERROR, namedError } from "./context";
import { OTP_LOGIN_CONFIG_ID, getAccessToken, sessionClient } from "./session";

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

// The provider owns challenge IDs across route changes. Only the screens
// that actually ask for an emailed code need these flows.
export function accountActions(
  challenges: { current: Record<string, string | null> },
  setUser: (user: User) => void,
  completeSignIn: () => Promise<void>,
  logout: () => Promise<void>,
) {
  // Tells our API to read the granted scope off the token and mark the account
  // verified.
  const recordVerification = async () => {
    // Forced refresh: a cached token may predate the grant and get a 403.
    await getAccessToken(true);
    setUser(await apiFetch<User>("/api/v1/auth/verify-email", { method: "POST" }));
  };

  const openStepUp = async (scope: string) => {
    const [sdk, flow] = await Promise.all([sessionClient(), import("./sdk")]);
    return flow.openStepUp(sdk, scope, challenges);
  };

  const startEmailVerification = async () => {
    // A second challenge would retire the code already in the inbox.
    if (challenges.current[EMAIL_VERIFY_SCOPE]) return;

    // Granted outright: nothing to type, so record it now.
    if ((await openStepUp(EMAIL_VERIFY_SCOPE)) === "continue") {
      await recordVerification();
    }
  };

  /**
   * Sends the code for a scope again, opening a fresh challenge when there is
   * none or the retry fails (an expired challenge can never be retried).
   */
  const resendCode = async (scope: string, open: () => Promise<void>) => {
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
  };

  const resendVerificationCode = () => resendCode(EMAIL_VERIFY_SCOPE, startEmailVerification);

  const verifyEmail = async (code: string) => {
    const challengeId = challenges.current[EMAIL_VERIFY_SCOPE];
    if (!challengeId) {
      throw new Error("No verification is in progress.");
    }
    // A wrong code throws here. On success the SDK refreshes the session.
    await (await sessionClient()).checkOTP({ code, challengeId });
    challenges.current[EMAIL_VERIFY_SCOPE] = null;
    await recordVerification();
  };

  // The emailed code is a login (Prelude has no anonymous step-up); the write
  // is authorized by a step-up on the session it opens. See CLAUDE.md,
  // "Password reset".
  const startPasswordReset = async (email: string) => {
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
  };

  const resendPasswordResetCode = async () => {
    await (await sessionClient()).retryOTP();
  };

  const confirmPasswordResetCode = async (code: string) => {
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
  };

  const startPasswordChange = async () => {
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
  };

  const confirmPasswordWriteCode = async (code: string) => {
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
  };

  const resendPasswordWriteCode = () => resendCode(PASSWORD_WRITE_SCOPE, startPasswordChange);

  return {
    startEmailVerification,
    verifyEmail,
    resendVerificationCode,
    startPasswordReset,
    resendPasswordResetCode,
    confirmPasswordResetCode,
    startPasswordChange,
    confirmPasswordWriteCode,
    resendPasswordWriteCode,
  };
}
