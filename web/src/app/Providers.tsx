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
  const t = useCommon();
  // React drops the optimistic state when the navigation finishes or is
  // superseded, even if the address stays the same.
  const [pending, setPending] = useOptimistic(false);
  useEffect(() => {
    const start = () => setPending(true);
    routerTransitions.addEventListener("start", start);
    return () => routerTransitions.removeEventListener("start", start);
  }, [setPending]);

  if (!pending) return null;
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
        // The catalog changes rarely, and on mobile focus fires on every app switch.
        refetchOnWindowFocus: false,
        staleTime: 60_000,
        retry: shouldRetry,
      },
    },
  });
}

/**
 * Everything every route renders inside, mounted once by the root layout.
 *
 * The query client is made per mount, in state, and never at module scope: on
 * a server a module-scope client would be one cache shared by every request,
 * so one visitor's data could render into another's page. In the browser the
 * root layout mounts once, so this is still one client for the session.
 */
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
        {/* Inside the query client: it invalidates caches on sign-in/out. */}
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
