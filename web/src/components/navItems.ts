import { useQueryClient } from "@tanstack/react-query";
import { Library, ListMusic, Search, Shield, User as UserIcon } from "lucide-react";
import { useCallback } from "react";

import { queries } from "@/api/hooks";
import { BrandIcon } from "@/components/brandIcon";
import { songSection } from "@/lib/listContext";
import { pathMatches, useCurrentHref, useRouter } from "@/lib/navigation";
import { hasRole, type User } from "@/lib/types";
import { useIntentPrefetch } from "@/lib/useIntentPrefetch";

/*
 * The navigation's entries, shared by the rail from `md` up and the bottom
 * bar below it, so the two offer the same screens to the same readers and
 * light the same one.
 */

export interface NavItem {
  to: string;
  label: "browse" | "profile" | "admin" | "catalog" | "lists";
  icon: typeof Search;
  /** The bottom bar's icon, where the column's would clash with its Search button. */
  barIcon?: typeof Search;
  /** Only shown when signed in. */
  authOnly?: boolean;
  adminOnly?: boolean;
  /**
   * Replaced by the identity card while signed in. A guest keeps the link:
   * `/profile` is the only home of the theme switch.
   */
  identityCard?: boolean;
  /** Loads the reader's lists on intent, so the screen opens with them. */
  warmsLists?: boolean;
}

const BROWSE: NavItem = {
  to: "/",
  label: "browse",
  icon: Search,
  // A magnifier beside the bar's Search button would be two of the same mark
  // for two different things. The brand's mark instead, which leads home from
  // the top of a desk's rail too, drawn in the tab's own color.
  barIcon: BrandIcon,
};

const PROFILE: NavItem = { to: "/profile", label: "profile", icon: UserIcon, identityCard: true };

/**
 * The console's entry. The section, not a screen: entries match on prefix, so
 * it stays lit across the console's screens. A phone reaches it from Profile.
 */
export const ADMIN_ITEM: NavItem = { to: "/admin", label: "admin", icon: Shield, adminOnly: true };

export const NAV_ITEMS: NavItem[] = [
  BROWSE,
  { to: "/catalog", label: "catalog", icon: Library },
  { to: "/lists", label: "lists", icon: ListMusic, authOnly: true, warmsLists: true },
  PROFILE,
  ADMIN_ITEM,
];

/** Whether `item` is offered to `user` at all, whatever draws it. */
export function offeredTo(item: NavItem, user: User | null): boolean {
  if (item.adminOnly) return hasRole(user?.role, "admin");
  if (item.authOnly) return Boolean(user);
  return true;
}

/**
 * The entries `user` is offered on the column, or on a phone's bottom bar
 * (`phone`), which has no Admin tab: a phone reaches the console from Profile.
 */
export function offeredEntries(user: User | null, { phone }: { phone: boolean }): NavItem[] {
  return NAV_ITEMS.filter((item) => offeredTo(item, user) && !(phone && item.adminOnly));
}

/**
 * The entry the reader is in, which the column and the bottom bar light and
 * the bar's pill names, so the three cannot disagree.
 *
 * A song has no entry of its own: it belongs to the list beside it
 * (`songSection`). A phone has no Admin tab, so there the console belongs to
 * Profile, from which a phone reaches it. Anywhere no entry claims (a song's
 * editor, an address that names nothing) is Browse, the catalog every other
 * screen leads back to: the pill must always say something, and the lit tab
 * must be what it says.
 *
 * Undefined for a song read from a list the reader has no entry for (a guest,
 * who is offered no Lists): the pill names that list, so lighting Browse would
 * say something else, and no entry is lit.
 */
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

// A persistent tab is visible on every page. Only warm its route on intent,
// including keyboard focus, and keep the signed-in Lists data warm too.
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
