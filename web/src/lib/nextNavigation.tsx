"use client";

import NextLink from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useMemo } from "react";

import { type BackendLinkProps, type NavigationBackend, NavigationProvider } from "./navigation";

function NextBackendLink({ href, replace, ...rest }: BackendLinkProps) {
  return <NextLink href={href} replace={replace} scroll={false} {...(rest as object)} />;
}

interface NavigationApiEntry {
  key: string;
  index: number;
}

function historyEntry(key?: string): NavigationApiEntry | undefined {
  const navigation = (
    window as {
      navigation?: { currentEntry: NavigationApiEntry | null; entries(): NavigationApiEntry[] };
    }
  ).navigation;
  if (!navigation) return undefined;
  const entry =
    key === undefined ? navigation.currentEntry : navigation.entries().find((e) => e.key === key);
  return entry && entry.index >= 0 ? { key: entry.key, index: entry.index } : undefined;
}

export function NextNavigation({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const params = useParams();

  const moves = useMemo(
    () => ({
      push: (href: string) => router.push(href, { scroll: false }),
      replace: (href: string) => router.replace(href, { scroll: false }),
      back: () => router.back(),
      refresh: () => router.refresh(),
      liveHref: () => window.location.pathname + window.location.search,
      writeSearch: (href: string, { replace }: { replace: boolean }) => {
        if (replace) window.history.replaceState(null, "", href);
        else window.history.pushState(null, "", href);
      },
      prefetch: (href: string) => router.prefetch(href, { kind: "full" }),
      historyEntry,
    }),
    [router],
  );

  const backend = useMemo<NavigationBackend>(
    () => ({ pathname, searchParams, params, ...moves, Link: NextBackendLink }),
    [pathname, searchParams, params, moves],
  );

  return <NavigationProvider backend={backend}>{children}</NavigationProvider>;
}
