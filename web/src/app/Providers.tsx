"use client";

import type { Locale } from "@/i18n/messages";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, type ReactNode, Suspense, useEffect, useOptimistic, useState } from "react";

import { PersonalNotesProvider } from "@/api/PersonalNotesProvider";
import { shouldRetry } from "@/api/client";
import { AuthProvider } from "@/auth/AuthProvider";
import { useCommon } from "@/i18n/common";
import { routerTransitions } from "@/instrumentation-client";
import { NextNavigation } from "@/lib/nextNavigation";
import { VerificationGate } from "@/routes/guards";
import { StartupSplash } from "./StartupSplash";

const Reporter = lazy(() => import("./web-vitals/Reporter"));

function NavigationProgress() {
  const [leaving, setLeaving] = useState(false);
  const [pending, setPending] = useOptimistic(leaving);
  useEffect(() => {
    const start = () => setPending(true);
    routerTransitions.addEventListener("start", start);
    return () => routerTransitions.removeEventListener("start", start);
  }, [setPending]);

  useEffect(() => {
    const navigation = window.navigation;
    if (!navigation) return;
    const reset = () => setLeaving(false);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    const navigate = (event: NavigateEvent) => {
      if (event.destination.sameDocument || !event.canIntercept || event.downloadRequest !== null)
        return;
      setLeaving(true);
      event.signal.addEventListener("abort", reset, { once: true });
    };
    navigation.addEventListener("navigate", navigate);
    window.addEventListener("pageshow", restore);
    return () => {
      navigation.removeEventListener("navigate", navigate);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  return pending ? <DelayedProgressBar /> : null;
}

function DelayedProgressBar() {
  const t = useCommon();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 150);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;
  return (
    <div
      role="progressbar"
      aria-label={t.loading}
      className="navigation-progress pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-floating h-[2px] overflow-hidden bg-fg-accent/15"
    >
      <div className="h-full w-1/3 bg-fg-accent" />
    </div>
  );
}

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        staleTime: 60_000,
        retry: shouldRetry,
      },
    },
  });
}

export function Providers({
  children,
  locale,
  reportVitals = false,
}: {
  children: ReactNode;
  locale: Locale;
  reportVitals?: boolean;
}) {
  const [queryClient] = useState(makeQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      {reportVitals && (
        <Suspense fallback={null}>
          <Reporter />
        </Suspense>
      )}
      <NextNavigation>
        <LocaleProvider locale={locale}>
          <NavigationProgress />
          <AuthProvider>
            <StartupSplash />
            <VerificationGate>
              <PersonalNotesProvider>{children}</PersonalNotesProvider>
            </VerificationGate>
          </AuthProvider>
        </LocaleProvider>
      </NextNavigation>
    </QueryClientProvider>
  );
}
