import { useQueryClient } from "@tanstack/react-query";
import { Library, ListMusic, Search, Shield, User as UserIcon } from "lucide-react";
import { useCallback } from "react";

import { queries } from "@/api/hooks";
import { BrandIcon } from "@/components/brandIcon";
import { songSection } from "@/lib/listContext";
import { pathMatches, useCurrentHref, useRouter } from "@/lib/navigation";
import { hasRole, type User } from "@/lib/types";
import { useIntentPrefetch } from "@/lib/useIntentPrefetch";

export interface NavItem {
  to: string;
  label: "browse" | "profile" | "admin" | "catalog" | "lists";
  icon: typeof Search;
  barIcon?: typeof Search;
  authOnly?: boolean;
  adminOnly?: boolean;
  identityCard?: boolean;
  warmsLists?: boolean;
}

const BROWSE: NavItem = {
  to: "/",
  label: "browse",
  icon: Search,
  barIcon: BrandIcon,
};

const PROFILE: NavItem = { to: "/profile", label: "profile", icon: UserIcon, identityCard: true };

export const ADMIN_ITEM: NavItem = { to: "/admin", label: "admin", icon: Shield, adminOnly: true };

export const NAV_ITEMS: NavItem[] = [
  BROWSE,
  { to: "/catalog", label: "catalog", icon: Library },
  { to: "/lists", label: "lists", icon: ListMusic, authOnly: true, warmsLists: true },
  PROFILE,
  ADMIN_ITEM,
];

export function offeredTo(item: NavItem, user: User | null): boolean {
  if (item.adminOnly) return hasRole(user?.role, "admin");
  if (item.authOnly) return Boolean(user);
  return true;
}

export function offeredEntries(user: User | null, { phone }: { phone: boolean }): NavItem[] {
  return NAV_ITEMS.filter((item) => offeredTo(item, user) && !(phone && item.adminOnly));
}

export function currentEntry(
  pathname: string,
  searchParams: Pick<URLSearchParams, "get">,
  user: User | null,
  { phone }: { phone: boolean },
): NavItem | undefined {
  const offered = offeredEntries(user, { phone });
  if (
    ["/people", "/performers", "/composers", "/lyricists"].includes(pathname) ||
    ["/genres", "/artists", "/decades", "/years"].some((path) => pathMatches(pathname, path))
  )
    return offered.find((item) => item.to === "/catalog");
  const section = songSection(pathname, searchParams);
  const claimed =
    section ?? (phone && pathMatches(pathname, ADMIN_ITEM.to) ? PROFILE.to : pathname);
  const entry = offered.find((item) => pathMatches(claimed, item.to));
  if (entry) return entry;
  return section && section !== BROWSE.to ? undefined : BROWSE;
}

export function useNavPrefetch(href: string, warmsLists = false) {
  const router = useRouter();
  const current = useCurrentHref();
  const queryClient = useQueryClient();
  const prefetch = useCallback(() => {
    if (href !== current) router.prefetch(href);
    if (warmsLists) void queryClient.prefetchQuery(queries.lists());
  }, [router, href, current, warmsLists, queryClient]);
  const intent = useIntentPrefetch(prefetch);
  return { prefetch: false as const, ...intent };
}
