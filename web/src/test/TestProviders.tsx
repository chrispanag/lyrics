import { QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";

import { PersonalNotesProvider } from "@/api/PersonalNotesProvider";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import type { Locale } from "@/i18n/messages";
import { stubAuth, testQueryClient } from "./providers";
import { AuthContext, UserContext, type AuthContextValue } from "@/auth/context";
import { TestRouter } from "@/lib/navigation";
import type { User } from "@/lib/types";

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
  route?: string | string[] | undefined;
  auth?: Partial<AuthContextValue> | undefined;
  queryClient?: ReturnType<typeof testQueryClient> | undefined;
  children: ReactNode;
}) {
  const [client] = useState(() => given ?? testQueryClient());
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
