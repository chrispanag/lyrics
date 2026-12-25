"use client";

import { describeCompliancy, type PasswordRule } from "@/auth/passwordRules";
import { useFeedback } from "@/i18n/useFeedback";
import { Languages } from "lucide-react";
import { messages, type Messages } from "@/i18n/messages";
import { useMessages, useChangeLocale } from "@/i18n/client";
import { useCallback, useEffect, useRef, useState, type SubmitEvent } from "react";

import { errorDetails, errorMessage } from "@/api/client";
import {
  PASSWORD_CHANGE_UNAVAILABLE_ERROR,
  PROFILE_LOAD_ERROR,
  RESET_UNCONFIGURED_ERROR,
} from "@/auth/context";
import { returnDestination } from "@/auth/returnTo";
import { useAuth } from "@/auth/useAuth";
import { ButtonLink } from "@/components/ButtonLink";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageTitle } from "@/components/textStyles";
import { Waiting } from "@/routes/guards";
import { Button, ErrorMessage, Field, Input, Notice } from "@/components/ui";
import { Wordmark } from "@/components/Wordmark";
import { cn } from "@/lib/cn";
import { Link, Redirect, useRouter, useSearchParams } from "@/lib/navigation";

/** Shell shared by every auth screen. */
function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const t = useMessages();
  const change = useChangeLocale();
  const other = t.locale === "el" ? "en" : "el";
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      {/* Titled per step, so a reset's steps (state, not routes) differ in history. */}
      <PageTitle name={title} />
      <div className="mb-8 text-center">
        <Wordmark size="lg" />
        <h1 className={cn(pageTitle, "mt-4")}>{title}</h1>
        <p className="mt-1 text-sm text-fg-muted">{subtitle}</p>
      </div>
      {children}
      <button
        type="button"
        className={linkClasses(
          "muted",
          "mt-4 inline-flex min-h-11 items-center gap-2 mx-auto text-sm",
        )}
        lang={other}
        onClick={() => change(other)}
      >
        <Languages aria-hidden className="size-4" />
        {messages[other].nativeName}
      </button>
    </div>
  );
}

/**
 * The lines under an auth screen's form: the other ways on, each a paragraph,
 * set in `linkClasses` tones.
 */
function AuthFooter({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 space-y-2 text-center text-sm text-fg-muted">{children}</div>;
}

export function LoginPage() {
  const t = useMessages();

  const { user, loading, login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useFeedback("");
  const [submitting, setSubmitting] = useState(false);

  // Wherever they were headed before being asked to sign in.
  const destination = returnDestination(useSearchParams());

  // Only a restored session redirects: `user` starts as a possibly expired
  // snapshot, which would bounce someone who came to sign in.
  if (user && !loading) return <Redirect href={destination} />;

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(email.trim(), password);
      router.replace(destination);
    } catch (caught) {
      // Credential errors are not distinguished, so registered emails don't leak.
      setError((t) =>
        caught instanceof Error && caught.name === PROFILE_LOAD_ERROR
          ? t.signInProfileFailed
          : errorMessage(t, caught, t.invalidLogin),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title={t.welcome} subtitle={t.signInToManage}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <ErrorMessage>{error}</ErrorMessage>}

        <Field label={t.email} htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <Field label={t.password} htmlFor="password">
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          {t.signIn}
        </Button>
      </form>

      <p className="mt-4 text-center text-sm">
        <Link href="/forgot-password" className={linkClasses("quiet")}>
          {t.forgotPassword}
        </Link>
      </p>

      <AuthFooter>
        <p>
          {t.noAccount}{" "}
          <Link href="/register" className={linkClasses("accent")}>
            {t.createOne}
          </Link>
        </p>
        <p>
          <Link href="/" className={linkClasses("quiet")}>
            {t.continueAsGuest}
          </Link>
        </p>
      </AuthFooter>
    </AuthShell>
  );
}

/**
 * Prelude's verdict on a password, checked on blur since each check is a round
 * trip. Shared by every screen that sets a password.
 */
function usePasswordHints() {
  const { validatePassword } = useAuth();
  const t = useMessages();
  const [hints, setHints] = useState<PasswordRule[]>([]);
  // The last verdict and its reasons together, to skip the repeat check submit's
  // blur causes; the password alone would skip it and show no reasons. Empty
  // verdicts are not remembered: validatePassword reports a failed fetch as one.
  const judged = useRef<{ password: string; failures: PasswordRule[] } | null>(null);

  const check = async (password: string) => {
    if (!password) return;
    if (judged.current?.password === password) {
      setHints(judged.current.failures);
      return;
    }

    const { failures } = await validatePassword(password);
    judged.current = failures.length > 0 ? { password, failures } : null;
    setHints(failures);
  };

  // Clears hints for an abandoned password.
  const clear = () => {
    judged.current = null;
    setHints([]);
  };

  return { hints: hints.map((rule) => describeCompliancy(t, rule)), check, clear };
}

/** The rules a typed password does not yet meet, in Prelude's own words. */
function PasswordHints({ hints }: { hints: string[] }) {
  if (hints.length === 0) return null;

  return (
    <ul className="space-y-1 text-xs text-fg-muted">
      {hints.map((hint) => (
        <li key={hint}>• {hint}</li>
      ))}
    </ul>
  );
}

/** How long the resend button rests, so a stuck user cannot mail-bomb themselves. */
const RESEND_COOLDOWN_SECONDS = 30;

/** The rest between one emailed code and the next, shared by every code screen. */
function useResendCooldown() {
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const startCooldown = useCallback(() => setCooldown(RESEND_COOLDOWN_SECONDS), []);

  return { cooldown, startCooldown };
}

/** "No code yet? Send another", showing the wait while the button rests. */
function ResendCodeLink({
  resending,
  cooldown,
  onResend,
}: {
  resending: boolean;
  cooldown: number;
  onResend: () => void;
}) {
  const t = useMessages();

  return (
    <p>
      {t.noCode}{" "}
      <button
        type="button"
        onClick={onResend}
        disabled={resending || cooldown > 0}
        className={linkClasses("accent")}
      >
        {cooldown > 0 ? t.resendIn(cooldown) : t.resend}
      </button>
    </p>
  );
}

export function RegisterPage() {
  const t = useMessages();

  const { user, loading, register } = useAuth();
  const router = useRouter();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useFeedback("");
  const [fieldErrors, setFieldErrors] = useFeedback<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const passwordHints = usePasswordHints();

  // Waits for the session, as the sign-in screen does.
  if (user && !loading) return <Redirect href="/" />;

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setFieldErrors(null);
    setSubmitting(true);

    try {
      await register({ email: email.trim(), password, displayName });
      // Straight to the code screen: the gate would send an unverified account there.
      router.replace("/verify-email");
    } catch (caught) {
      setError((t) =>
        caught instanceof Error && caught.name === PROFILE_LOAD_ERROR
          ? t.signInProfileFailed
          : errorMessage(t, caught, t.registrationFailed),
      );
      setFieldErrors((t) => errorDetails(t, caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title={t.createAnAccount} subtitle={t.buildAndShare}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <ErrorMessage>{error}</ErrorMessage>}

        <Field label={t.name} htmlFor="display-name" hint={t.optional}>
          <Input
            id="display-name"
            autoComplete="name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </Field>

        <Field label={t.email} htmlFor="email" error={fieldErrors.email}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <Field label={t.password} htmlFor="password" error={fieldErrors.password}>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            onBlur={() => passwordHints.check(password)}
          />
        </Field>

        <PasswordHints hints={passwordHints.hints} />

        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          {t.createAccount}
        </Button>
      </form>

      <AuthFooter>
        <p>
          {t.alreadyMember}{" "}
          <Link href="/login" className={linkClasses("accent")}>
            {t.signIn}
          </Link>
        </p>
      </AuthFooter>
    </AuthShell>
  );
}

/** Digits in a Prelude code, mirroring the application's `code_size`. */
const CODE_LENGTH = 6;

/**
 * Whether a thrown value is Prelude's "that code was wrong". By name, so this
 * page imports nothing from the SDK.
 */
function isBadCode(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "BadCheckCodeError";
}

/**
 * Whether a thrown value is "this build has no OTP login configuration", so an
 * operator-fixable failure does not read as an outage.
 */
function isUnconfigured(caught: unknown): boolean {
  return caught instanceof Error && caught.name === RESET_UNCONFIGURED_ERROR;
}

/**
 * Whether Prelude rejected the password itself. `changePassword` bypasses our
 * API, so `errorMessage` cannot name the reason.
 */
function isInvalidPassword(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "InvalidPasswordError";
}

/**
 * Whether the change screen was refused because the step-up granted
 * `prld:pwd:write` with no code. Operator-fixable; must not read as an outage.
 */
function isChangeUnavailable(caught: unknown): boolean {
  return caught instanceof Error && caught.name === PASSWORD_CHANGE_UNAVAILABLE_ERROR;
}

/**
 * Whether the `prld:pwd:write` grant expired. Named, or it reads as "try another
 * password", which no password satisfies.
 */
function isExpiredGrant(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "ForbiddenError";
}

/** The emailed-code field, shared by every screen that asks for one. */
function CodeField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string | undefined;
  onChange: (code: string) => void;
}) {
  return (
    <Field label={label} htmlFor="code" error={error}>
      <Input
        id="code"
        // Numeric keypad, and one-time-code autofill from the mail notification.
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        required
        className="text-center text-lg tracking-[0.4em]"
        value={value}
        // Non-digits are stripped, so a pasted "Code: 123456" works.
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
      />
    </Field>
  );
}

/** The new-password field, shared by the reset and change screens. */
function NewPasswordField({
  value,
  hints,
  onChange,
  onCheck,
}: {
  value: string;
  hints: string[];
  onChange: (password: string) => void;
  onCheck: () => void;
}) {
  const t = useMessages();

  return (
    <>
      <Field label={t.newPassword} htmlFor="new-password">
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          autoFocus
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onCheck}
        />
      </Field>

      <PasswordHints hints={hints} />
    </>
  );
}

/**
 * What to say when the code permitting a password write is refused. Naming a
 * wrong digit leaks nothing here; the reset's first code step must not use this.
 */
function writeCodeMessage(t: Messages, caught: unknown): string {
  return isBadCode(caught) ? t.wrongCode : t.requestAnother;
}

/**
 * What to say when Prelude refused a new password. */
function passwordSaveFailure(t: Messages, caught: unknown, expired: string): string {
  if (isExpiredGrant(caught)) return expired;
  if (isInvalidPassword(caught)) return t.passwordRejected;
  return errorMessage(t, caught, t.passwordUnsaved);
}

/**
 * Offers, after a password change, to end the other sessions. Its failures are
 * its own, so they cannot read as the password not saving.
 */
function SignOutOthersPanel() {
  const t = useMessages();

  const { signOutOtherDevices } = useAuth();
  const [error, setError] = useFeedback("");
  const [submitting, setSubmitting] = useState(false);
  const [signedOut, setSignedOut] = useState(false);

  if (signedOut) return <Notice>{t.signedOutOthers}</Notice>;

  const onSignOutOthers = async () => {
    setError(null);
    setSubmitting(true);

    try {
      await signOutOtherDevices();
      setSignedOut(true);
    } catch (caught) {
      setError((t) => errorMessage(t, caught, t.signOutOthersFailed));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <p className="text-sm text-fg-muted">{t.endSessions}</p>
      <Button
        type="button"
        variant="secondary"
        size="lg"
        className="w-full"
        loading={submitting}
        onClick={onSignOutOthers}
      >
        {t.signOutOthers}
      </Button>
    </>
  );
}

/**
 * Which of the reset's steps is on screen. `confirm` is the step-up's second
 * code; whether it is visited is Prelude's answer, so both routes must work.
 */
type ResetStep = "email" | "code" | "confirm" | "password" | "done";

/**
 * Resets a forgotten password. The emailed code is a login, so the visitor is
 * signed in from the code step on. See CLAUDE.md, "Password reset".
 */
export function ForgotPasswordPage() {
  const t = useMessages();

  const {
    startPasswordReset,
    resendPasswordResetCode,
    confirmPasswordResetCode,
    confirmPasswordWriteCode,
    resendPasswordWriteCode,
    changePassword,
  } = useAuth();

  const [step, setStep] = useState<ResetStep>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  // Separate from the first code, which would otherwise carry over spent.
  const [confirmCode, setConfirmCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useFeedback("");
  const [notice, setNotice] = useFeedback("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const passwordHints = usePasswordHints();
  const { cooldown, startCooldown } = useResendCooldown();

  // Clears the previous attempt's messages.
  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  // Back to the first step, keeping only the address. The code and the grant
  // both expire, and the steps are state, so Back is no exit.
  const startOver = () => {
    resetFeedback();
    setCode("");
    setConfirmCode("");
    setPassword("");
    // Drop hints for the abandoned password.
    passwordHints.clear();
    setStep("email");
  };

  const onSubmitEmail = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      await startPasswordReset(email.trim());
      // On to the code form whatever the address: branching here would reveal
      // which addresses have accounts.
      setStep("code");
    } catch (caught) {
      setError((t) =>
        isUnconfigured(caught) ? t.resetUnavailable : errorMessage(t, caught, t.sendCodeFailed),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmitCode = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      const { secondCodeSent } = await confirmPasswordResetCode(code);
      // Prelude decides: a second code, or a grant with none.
      if (secondCodeSent) {
        // A code just went out, so the shared cooldown restarts for it.
        startCooldown();
      }
      setStep(secondCodeSent ? "confirm" : "password");
    } catch (caught) {
      // One message for every failure, or this step reveals which addresses are
      // registered. The cause goes to the console.
      console.error("Password reset code could not be checked:", caught);
      setError((t) => t.expiredCode);
    } finally {
      setSubmitting(false);
    }
  };

  // Every observable is identical whether the retry succeeds or fails, or it
  // reveals which addresses are registered. The cause goes to the console.
  const onResend = async () => {
    resetFeedback();
    setResending(true);

    try {
      await resendPasswordResetCode();
    } catch (caught) {
      console.error("A new password reset code could not be sent:", caught);
    } finally {
      startCooldown();
      setCode("");
      setNotice((t) => t.codeResent);
      setResending(false);
    }
  };

  const onSubmitConfirmCode = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      await confirmPasswordWriteCode(confirmCode);
      setStep("password");
    } catch (caught) {
      // Only a real account reaches this step, so a wrong code can be named.
      console.error("The password confirmation code could not be checked:", caught);
      setError((t) => writeCodeMessage(t, caught));
    } finally {
      setSubmitting(false);
    }
  };

  const onResendConfirmCode = async () => {
    resetFeedback();
    setResending(true);

    try {
      await resendPasswordWriteCode();
      startCooldown();
      setConfirmCode("");
      setNotice((t) => t.codeResent);
    } catch (caught) {
      setError((t) => errorMessage(t, caught, t.codeNotSent));
    } finally {
      setResending(false);
    }
  };

  const onSubmitPassword = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      await changePassword(password);
      setStep("done");
    } catch (caught) {
      // Prelude's errors bypass errorMessage, and the visitor is signed in, so
      // causes can be named.
      console.error("The new password could not be saved:", caught);
      setError((t) => passwordSaveFailure(t, caught, t.resetExpired));
      if (isInvalidPassword(caught)) await passwordHints.check(password);
    } finally {
      setSubmitting(false);
    }
  };

  // No redirect for a signed-in visitor: the accepted code is a login, so a
  // redirect would eject them one step short of the new password.

  if (step === "email") {
    return (
      <AuthShell title={t.resetPassword} subtitle={t.sendLoginCode}>
        <form onSubmit={onSubmitEmail} className="space-y-4" noValidate>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          <Field label={t.email} htmlFor="email">
            <Input
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              autoFocus
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" loading={submitting}>
            {t.emailCode}
          </Button>
        </form>

        <AuthFooter>
          <p>
            <Link href="/login" className={linkClasses("quiet")}>
              {t.backToSignIn}
            </Link>
          </p>
        </AuthFooter>
      </AuthShell>
    );
  }

  if (step === "code") {
    return (
      <AuthShell title={t.checkEmail} subtitle={t.codeSent(CODE_LENGTH, email.trim())}>
        <form onSubmit={onSubmitCode} className="space-y-4" noValidate>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {notice && <Notice>{notice}</Notice>}

          <CodeField label={t.resetCode} value={code} onChange={setCode} />

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting}
            disabled={code.length < CODE_LENGTH}
          >
            {t.continue}
          </Button>
        </form>

        <AuthFooter>
          <ResendCodeLink resending={resending} cooldown={cooldown} onResend={onResend} />
          <p>
            {t.wrongAddress}{" "}
            <button type="button" onClick={startOver} className={linkClasses("muted")}>
              {t.startOver}
            </button>
          </p>
        </AuthFooter>
      </AuthShell>
    );
  }

  if (step === "confirm") {
    return (
      <AuthShell title={t.oneMoreCode} subtitle={t.secondCodeSent(email.trim())}>
        <form onSubmit={onSubmitConfirmCode} className="space-y-4" noValidate>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {notice && <Notice>{notice}</Notice>}

          {/* Explains the second code, which otherwise reads as the first failing. */}
          <p className="text-sm text-fg-muted">{t.confirmBeforePassword}</p>

          <CodeField label={t.confirmationCode} value={confirmCode} onChange={setConfirmCode} />

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting}
            disabled={confirmCode.length < CODE_LENGTH}
          >
            {t.continue}
          </Button>
        </form>

        <AuthFooter>
          <ResendCodeLink
            resending={resending}
            cooldown={cooldown}
            onResend={onResendConfirmCode}
          />
          <p>
            <button type="button" onClick={startOver} className={linkClasses("muted")}>
              {t.startOver}
            </button>
          </p>
        </AuthFooter>
      </AuthShell>
    );
  }

  if (step === "password") {
    return (
      <AuthShell title={t.choosePassword} subtitle={t.replacesForgotten}>
        <form onSubmit={onSubmitPassword} className="space-y-4" noValidate>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          <NewPasswordField
            value={password}
            hints={passwordHints.hints}
            onChange={setPassword}
            onCheck={() => passwordHints.check(password)}
          />

          <Button type="submit" size="lg" className="w-full" loading={submitting}>
            {t.savePassword}
          </Button>
        </form>

        <AuthFooter>
          <p>
            <button type="button" onClick={startOver} className={linkClasses("muted")}>
              {t.restartWithCode}
            </button>
          </p>
        </AuthFooter>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t.passwordChanged} subtitle={t.signedInWithPassword}>
      <div className="space-y-4">
        <SignOutOthersPanel />

        <ButtonLink href="/" variant="primary" size="lg" className="w-full">
          {t.continueToApp}
        </ButtonLink>
      </div>
    </AuthShell>
  );
}

/**
 * Confirms a new account's email address; every unverified visitor is held
 * here. Sign-out is the exit for a mistyped address.
 */
export function VerifyEmailPage() {
  const t = useMessages();

  const { user, loading, startEmailVerification, verifyEmail, resendVerificationCode, logout } =
    useAuth();
  const router = useRouter();

  const [code, setCode] = useState("");
  const [error, setError] = useFeedback("");
  const [fieldErrors, setFieldErrors] = useFeedback<Record<string, string>>({});
  const [notice, setNotice] = useFeedback("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [sending, setSending] = useState(true);
  const started = useRef(false);
  const { cooldown, startCooldown } = useResendCooldown();

  // Sent on open: the challenge belongs to the browser's Prelude session. The
  // ref stops StrictMode's double run from retiring the first code.
  useEffect(() => {
    // Hooks run before the redirects below, so a verified or signed-out visitor
    // must not open a challenge here; nor may anyone before the restore settles.
    if (loading || !user || user.email_verified_at) return;
    if (started.current) return;
    started.current = true;

    // No cancellation flag: under StrictMode the cleanup would discard the run
    // that opened the challenge, leaving "Sending code…" forever.
    void (async () => {
      try {
        await startEmailVerification();
      } catch (caught) {
        // Lets a resend open a challenge again.
        started.current = false;
        setError((t) => errorMessage(t, caught, t.codeUnsendable));
      } finally {
        setSending(false);
      }
    })();
  }, [loading, startEmailVerification, user, setError]);

  // Reached by redirect, so a reload lands here mid-restore; wait, or it bounces
  // to sign-in.
  if (loading) return <Waiting title={t.checkEmail} />;
  if (!user) return <Redirect href="/login" />;
  if (user.email_verified_at) return <Redirect href="/" />;

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setFieldErrors(null);
    setNotice(null);
    setSubmitting(true);

    try {
      await verifyEmail(code);
      router.replace("/");
    } catch (caught) {
      // A wrong code is a Prelude SDK error, named so a typo reads as one.
      setError((t) => (isBadCode(caught) ? t.wrongCode : errorMessage(t, caught, t.checkFailed)));
      setFieldErrors((t) => errorDetails(t, caught));
    } finally {
      setSubmitting(false);
    }
  };

  const onResend = async () => {
    setError(null);
    setFieldErrors(null);
    setNotice(null);
    setResending(true);

    try {
      await resendVerificationCode();
      startCooldown();
      setCode("");
      setNotice((t) => t.codeResent);
    } catch (caught) {
      setError((t) => errorMessage(t, caught, t.codeNotSent));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell title={t.checkEmail} subtitle={t.codeSent(CODE_LENGTH, user.email)}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {notice && <Notice>{notice}</Notice>}

        <CodeField
          label={t.verificationCode}
          value={code}
          error={fieldErrors.code}
          onChange={setCode}
        />

        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={submitting || sending}
          disabled={code.length < CODE_LENGTH}
        >
          {sending ? t.sendingCode : t.verifyEmail}
        </Button>
      </form>

      <AuthFooter>
        {/* Held while the opening code is in flight, or a second step-up retires it. */}
        <ResendCodeLink resending={resending || sending} cooldown={cooldown} onResend={onResend} />
        <p>
          {t.wrongAddress}{" "}
          <button type="button" onClick={() => logout()} className={linkClasses("muted")}>
            {t.signOut}
          </button>
        </p>
      </AuthFooter>
    </AuthShell>
  );
}

/** Which of the change-password steps is on screen, `unavailable` included. */
type ChangeStep = "code" | "password" | "done" | "unavailable";

/**
 * Changes a signed-in user's password. The emailed code is the only proof, so
 * there is no "current password" field and a no-code grant is refused. See
 * CLAUDE.md, "Changing a password while signed in".
 */
export function ChangePasswordPage() {
  const t = useMessages();

  const {
    user,
    startPasswordChange,
    confirmPasswordWriteCode,
    resendPasswordWriteCode,
    changePassword,
  } = useAuth();

  const [step, setStep] = useState<ChangeStep>("code");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useFeedback("");
  const [notice, setNotice] = useFeedback("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [sending, setSending] = useState(true);
  const passwordHints = usePasswordHints();
  const { cooldown, startCooldown } = useResendCooldown();
  const started = useRef(false);

  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  // Sent on open, as on the verification screen; the ref survives StrictMode.
  useEffect(() => {
    // Hooks run before the redirect below; a signed-out visitor opens nothing.
    if (!user) return;
    if (started.current) return;
    started.current = true;

    // No cancellation flag, as on the verification screen.
    void (async () => {
      try {
        await startPasswordChange();
      } catch (caught) {
        // Lets a resend open a challenge again.
        started.current = false;
        if (isChangeUnavailable(caught)) {
          // Not retryable by the visitor; say so rather than wait for no code.
          console.error("The password change step-up asked for nothing:", caught);
          setStep("unavailable");
          return;
        }
        setError((t) => errorMessage(t, caught, t.codeUnsendable));
      } finally {
        setSending(false);
      }
    })();
  }, [startPasswordChange, user, setError]);

  // Covers the session ending while the screen is open.
  if (!user) return <Redirect href="/login" />;

  const onSubmitCode = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      await confirmPasswordWriteCode(code);
      setStep("password");
    } catch (caught) {
      // Signed in to their own account, so a wrong code can be named.
      console.error("The password change code could not be checked:", caught);
      setError((t) => writeCodeMessage(t, caught));
    } finally {
      setSubmitting(false);
    }
  };

  const onResend = async () => {
    resetFeedback();
    setResending(true);

    try {
      await resendPasswordWriteCode();
      startCooldown();
      setCode("");
      setNotice((t) => t.codeResent);
    } catch (caught) {
      // A fresh challenge rereads the configuration, so the no-code refusal can
      // surface here too.
      if (isChangeUnavailable(caught)) {
        console.error("The password change step-up asked for nothing:", caught);
        setStep("unavailable");
        return;
      }
      setError((t) => errorMessage(t, caught, t.codeNotSent));
    } finally {
      setResending(false);
    }
  };

  // The grant can expire under the password form, so this asks for a new code;
  // the spent challenge cannot be reused.
  const startAgain = async () => {
    setPassword("");
    // Drop hints for the abandoned password.
    passwordHints.clear();
    setStep("code");
    await onResend();
  };

  const onSubmitPassword = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      await changePassword(password);
      setStep("done");
    } catch (caught) {
      // As on the reset; only the expired sentence differs.
      console.error("The new password could not be saved:", caught);
      setError((t) => passwordSaveFailure(t, caught, t.confirmationExpired));
      if (isInvalidPassword(caught)) await passwordHints.check(password);
    } finally {
      setSubmitting(false);
    }
  };

  if (step === "unavailable") {
    return (
      <AuthShell title={t.unavailable} subtitle={t.cannotChangePassword}>
        <div className="space-y-4">
          <ErrorMessage>{t.emailConfirmationUnavailable}</ErrorMessage>
          {/* The reset proves the same mailbox by the same kind of code. */}
          <p className="text-sm text-fg-muted">{t.resetAlternative}</p>
          <ButtonLink href="/forgot-password" variant="primary" size="lg" className="w-full">
            {t.resetInstead}
          </ButtonLink>
          <ButtonLink href="/profile" variant="secondary" size="lg" className="w-full">
            {t.backToProfile}
          </ButtonLink>
        </div>
      </AuthShell>
    );
  }

  if (step === "code") {
    return (
      <AuthShell title={t.confirmIdentity} subtitle={t.sentTo(user.email)}>
        <form onSubmit={onSubmitCode} className="space-y-4" noValidate>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {notice && <Notice>{notice}</Notice>}

          <CodeField label={t.confirmationCode} value={code} onChange={setCode} />

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting || sending}
            disabled={code.length < CODE_LENGTH}
          >
            {sending ? t.sendingCode : t.continue}
          </Button>
        </form>

        <AuthFooter>
          {/* Held while the first code is in flight, as on the verification screen. */}
          <ResendCodeLink
            resending={resending || sending}
            cooldown={cooldown}
            onResend={onResend}
          />
          <p>
            <Link href="/profile" className={linkClasses("muted")}>
              {t.backToProfile}
            </Link>
          </p>
        </AuthFooter>
      </AuthShell>
    );
  }

  if (step === "password") {
    return (
      <AuthShell title={t.choosePassword} subtitle={t.replacesCurrent}>
        <form onSubmit={onSubmitPassword} className="space-y-4" noValidate>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          <NewPasswordField
            value={password}
            hints={passwordHints.hints}
            onChange={setPassword}
            onCheck={() => passwordHints.check(password)}
          />

          <Button type="submit" size="lg" className="w-full" loading={submitting}>
            {t.savePassword}
          </Button>
        </form>

        <AuthFooter>
          <p>
            {/* Disabled while working: no cooldown has started to stop a second code. */}
            <button
              type="button"
              onClick={startAgain}
              disabled={resending}
              className={linkClasses("muted")}
            >
              {t.restartWithCode}
            </button>
          </p>
        </AuthFooter>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t.passwordChanged} subtitle={t.useNewPassword}>
      <div className="space-y-4">
        <SignOutOthersPanel />

        <ButtonLink href="/profile" variant="primary" size="lg" className="w-full">
          {t.backToProfile}
        </ButtonLink>
      </div>
    </AuthShell>
  );
}
