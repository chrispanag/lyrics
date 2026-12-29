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

  const destination = returnDestination(useSearchParams());

  if (user && !loading) return <Redirect href={destination} />;

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(email.trim(), password);
      router.replace(destination);
    } catch (caught) {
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

function usePasswordHints() {
  const { validatePassword } = useAuth();
  const t = useMessages();
  const [hints, setHints] = useState<PasswordRule[]>([]);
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

  const clear = () => {
    judged.current = null;
    setHints([]);
  };

  return { hints: hints.map((rule) => describeCompliancy(t, rule)), check, clear };
}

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

const RESEND_COOLDOWN_SECONDS = 30;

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

  if (user && !loading) return <Redirect href="/" />;

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setFieldErrors(null);
    setSubmitting(true);

    try {
      await register({ email: email.trim(), password, displayName });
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

const CODE_LENGTH = 6;

function isBadCode(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "BadCheckCodeError";
}

function isUnconfigured(caught: unknown): boolean {
  return caught instanceof Error && caught.name === RESET_UNCONFIGURED_ERROR;
}

function isInvalidPassword(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "InvalidPasswordError";
}

function isChangeUnavailable(caught: unknown): boolean {
  return caught instanceof Error && caught.name === PASSWORD_CHANGE_UNAVAILABLE_ERROR;
}

function isExpiredGrant(caught: unknown): boolean {
  return caught instanceof Error && caught.name === "ForbiddenError";
}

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
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        required
        className="text-center text-lg tracking-[0.4em]"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
      />
    </Field>
  );
}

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

function writeCodeMessage(t: Messages, caught: unknown): string {
  return isBadCode(caught) ? t.wrongCode : t.requestAnother;
}

function passwordSaveFailure(t: Messages, caught: unknown, expired: string): string {
  if (isExpiredGrant(caught)) return expired;
  if (isInvalidPassword(caught)) return t.passwordRejected;
  return errorMessage(t, caught, t.passwordUnsaved);
}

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

type ResetStep = "email" | "code" | "confirm" | "password" | "done";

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
  const [confirmCode, setConfirmCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useFeedback("");
  const [notice, setNotice] = useFeedback("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const passwordHints = usePasswordHints();
  const { cooldown, startCooldown } = useResendCooldown();

  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const startOver = () => {
    resetFeedback();
    setCode("");
    setConfirmCode("");
    setPassword("");
    passwordHints.clear();
    setStep("email");
  };

  const onSubmitEmail = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      await startPasswordReset(email.trim());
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
      if (secondCodeSent) {
        startCooldown();
      }
      setStep(secondCodeSent ? "confirm" : "password");
    } catch (caught) {
      console.error("Password reset code could not be checked:", caught);
      setError((t) => t.expiredCode);
    } finally {
      setSubmitting(false);
    }
  };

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
      console.error("The new password could not be saved:", caught);
      setError((t) => passwordSaveFailure(t, caught, t.resetExpired));
      if (isInvalidPassword(caught)) await passwordHints.check(password);
    } finally {
      setSubmitting(false);
    }
  };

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

  useEffect(() => {
    if (loading || !user || user.email_verified_at) return;
    if (started.current) return;
    started.current = true;

    void (async () => {
      try {
        await startEmailVerification();
      } catch (caught) {
        started.current = false;
        setError((t) => errorMessage(t, caught, t.codeUnsendable));
      } finally {
        setSending(false);
      }
    })();
  }, [loading, startEmailVerification, user, setError]);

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

type ChangeStep = "code" | "password" | "done" | "unavailable";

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

  useEffect(() => {
    if (!user) return;
    if (started.current) return;
    started.current = true;

    void (async () => {
      try {
        await startPasswordChange();
      } catch (caught) {
        started.current = false;
        if (isChangeUnavailable(caught)) {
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

  if (!user) return <Redirect href="/login" />;

  const onSubmitCode = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);

    try {
      await confirmPasswordWriteCode(code);
      setStep("password");
    } catch (caught) {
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

  const startAgain = async () => {
    setPassword("");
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
