import type { QueryClient } from "@tanstack/react-query";
import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

import { testQueryClient } from "./providers";
import { TestProviders } from "./TestProviders";
import type { AuthContextValue } from "@/auth/context";
import type { Locale } from "@/i18n/messages";
import type { User } from "@/lib/types";

export function renderWithProviders(
  ui: ReactElement,
  options: {
    user?: User | null;
    locale?: Locale;
    route?: string | string[];
    auth?: Partial<AuthContextValue>;
    queryClient?: QueryClient;
  } & Omit<RenderOptions, "wrapper"> = {},
) {
  const {
    locale,
    user = null,
    route = "/",
    auth,
    queryClient = testQueryClient(),
    ...rest
  } = options;

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <TestProviders
        locale={locale}
        user={user}
        route={route}
        auth={auth}
        queryClient={queryClient}
      >
        {children}
      </TestProviders>
    );
  }

  return { queryClient, ...render(ui, { wrapper: Wrapper, ...rest }) };
}
