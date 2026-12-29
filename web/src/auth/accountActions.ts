import { apiFetch } from "@/api/client";
import type { User } from "@/lib/types";
import { PASSWORD_CHANGE_UNAVAILABLE_ERROR, RESET_UNCONFIGURED_ERROR, namedError } from "./context";
import { OTP_LOGIN_CONFIG_ID, getAccessToken, sessionClient } from "./session";

const EMAIL_VERIFY_SCOPE = "email:verify";

const PASSWORD_WRITE_SCOPE = "prld:pwd:write";

export function accountActions(
  challenges: { current: Record<string, string | null> },
  setUser: (user: User) => void,
  completeSignIn: () => Promise<void>,
  logout: () => Promise<void>,
) {
  const recordVerification = async () => {
    await getAccessToken(true);
    setUser(await apiFetch<User>("/api/v1/auth/verify-email", { method: "POST" }));
  };

  const openStepUp = async (scope: string) => {
    const [sdk, flow] = await Promise.all([sessionClient(), import("./sdk")]);
    return flow.openStepUp(sdk, scope, challenges);
  };

  const startEmailVerification = async () => {
    if (challenges.current[EMAIL_VERIFY_SCOPE]) return;

    if ((await openStepUp(EMAIL_VERIFY_SCOPE)) === "continue") {
      await recordVerification();
    }
  };

  const resendCode = async (scope: string, open: () => Promise<void>) => {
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
  };

  const resendVerificationCode = () => resendCode(EMAIL_VERIFY_SCOPE, startEmailVerification);

  const verifyEmail = async (code: string) => {
    const challengeId = challenges.current[EMAIL_VERIFY_SCOPE];
    if (!challengeId) {
      throw new Error("No verification is in progress.");
    }
    await (await sessionClient()).checkOTP({ code, challengeId });
    challenges.current[EMAIL_VERIFY_SCOPE] = null;
    await recordVerification();
  };

  const startPasswordReset = async (email: string) => {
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
  };

  const resendPasswordResetCode = async () => {
    await (await sessionClient()).retryOTP();
  };

  const confirmPasswordResetCode = async (code: string) => {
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
  };

  const startPasswordChange = async () => {
    if (challenges.current[PASSWORD_WRITE_SCOPE]) return;

    if ((await openStepUp(PASSWORD_WRITE_SCOPE)) === "continue") {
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
    await sdk.checkOTP({ code, challengeId });
    challenges.current[PASSWORD_WRITE_SCOPE] = null;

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
