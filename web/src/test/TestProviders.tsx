import { QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";

import { PersonalNotesProvider } from "@/api/PersonalNotesProvider";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import type { Locale } from "@/i18n/messages";
import { stubAuth, testQueryClient } from "./providers";
import { AuthContext, UserContext, type AuthContextValue } from "@/auth/context";
import { TestRouter } from "@/lib/navigation";
import type { User } from "@/lib/types";

/**
 * The query client, router and auth stub a component reaches for outside
 * the root layout, nested once for `renderWithProviders` and the Storybook preview.
 * The router is the seam's `TestRouter`, so moving routers changes nothing
 * here: it is the seam's in-memory backend, so nothing here mocks Next.
 * Pass `queryClient` to keep a handle on it; otherwise each mount makes its own.
 */
export function TestProviders({
  locale = "en",
  user = null,
  route = "/",
  auth,
  queryClient: given,
  children,
}: {
  locale?: Locale | undefined;
  user?: User | null | undefined;
  /** The address to render at, or the history behind it (oldest first). */
  route?: string | string[] | undefined;
  auth?: Partial<AuthContextValue> | undefined;
  queryClient?: ReturnType<typeof testQueryClient> | undefined;
  children: ReactNode;
}) {
  const [client] = useState(() => given ?? testQueryClient());
  // Stable across re-renders, or every consumer of the context re-renders too.
  const authValue = useMemo(() => stubAuth(user, auth), [user, auth]);

  return (
    <QueryClientProvider client={client}>
      <TestRouter entries={Array.isArray(route) ? route : [route]}>
        <LocaleProvider locale={locale}>
          <AuthContext value={authValue}>
            <UserContext value={authValue.user}>
              <PersonalNotesProvider>{children}</PersonalNotesProvider>
            </UserContext>
          </AuthContext>
        </LocaleProvider>
      </TestRouter>
    </QueryClientProvider>
  );
}
