"use client";

import { useCommon } from "@/i18n/common";
import { LogIn } from "lucide-react";
import { type ReactNode, useContext, useEffect } from "react";

import { UserContext } from "@/auth/context";
import { Avatar } from "@/components/Avatar";
import { BottomBar } from "@/components/BottomBar";
import {
  currentEntry,
  NAV_ITEMS,
  type NavItem,
  offeredTo,
  useNavPrefetch,
} from "@/components/navItems";
import { litFill } from "@/components/cardStyles";
import { tabLabelText } from "@/components/textStyles";
import { BrandMark } from "@/components/Wordmark";
import { cn } from "@/lib/cn";
import { Link, NavLink, usePathname, useSearchParams } from "@/lib/navigation";
import { revealChrome } from "@/lib/scrollChrome";
import { animateTap, pressIcon } from "@/lib/animateTap";
import { SITE_NAME } from "@/lib/site";

function railEntryClass(lit: boolean, rest?: string, named = false): string {
  return cn(
    "rail-entry group relative grid size-12 place-items-center rounded-control transition-colors",
    named &&
      "pointer-coarse:h-auto pointer-coarse:min-h-12 pointer-coarse:w-14 pointer-coarse:gap-0.5 pointer-coarse:py-1.5",
    litFill(lit),
    lit ? "text-fg-accent-subtle" : rest,
  );
}

export function Layout({ children }: { children?: ReactNode }) {
  const pathname = usePathname();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    revealChrome();
  }, [pathname]);

  return (
    <div
      className="min-h-dvh md:flex"
      onPointerDownCapture={pressIcon}
      onPointerUpCapture={pressIcon}
      onPointerCancelCapture={pressIcon}
      onClickCapture={animateTap}
    >
      <NavRail />

      <main className="@container/app min-w-0 flex-1 md:isolate">
        <div
          className={cn(
            "pb-[calc(var(--bottom-bar-clearance)+--spacing(4))] md:pb-8 @3xl/app:pb-0",
            "@max-3xl/app:min-h-dvh @max-3xl/app:sheet-surface",
          )}
        >
          {children}
        </div>
      </main>

      <BottomBar />
    </div>
  );
}

function RailLabel({ children, captioned = false }: { children: ReactNode; captioned?: boolean }) {
  return (
    <span
      className={cn(
        "pointer-events-none absolute top-1/2 left-full z-floating ml-2 -translate-y-1/2",
        "rounded-compact bg-fg px-2.5 py-1.5 text-left text-xs font-medium whitespace-nowrap text-canvas",
        "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:transition-opacity",
        captioned && "pointer-coarse:opacity-0!",
        "forced-colors:border",
      )}
    >
      {children}
    </span>
  );
}

function RailCaption({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn("hidden max-w-full truncate pointer-coarse:block", tabLabelText)}
    >
      {children}
    </span>
  );
}

function RailEntry({ item, active }: { item: NavItem; active: boolean }) {
  const t = useCommon();
  const intent = useNavPrefetch(item.to, item.warmsLists);

  return (
    <NavLink
      href={item.to}
      active={active}
      data-guest-only={item.identityCard || undefined}
      {...intent}
      className={({ isActive }) => railEntryClass(isActive, "text-fg-tertiary", true)}
    >
      <item.icon aria-hidden className="size-5" />
      <RailLabel captioned>{t[item.label]}</RailLabel>
      <RailCaption>{t[item.label]}</RailCaption>
    </NavLink>
  );
}

function NavRail() {
  const t = useCommon();
  const user = useContext(UserContext);
  const home = useNavPrefetch("/");
  const account = useNavPrefetch(user ? "/profile" : "/login");
  const current = currentEntry(usePathname(), useSearchParams(), user, { phone: false });

  const links = NAV_ITEMS.filter((item) => offeredTo(item, user) && !(item.identityCard && user));

  return (
    <aside className="sticky top-0 z-sticky hidden h-dvh w-16 shrink-0 flex-col items-center pt-[calc(var(--sheet-inset)+--spacing(3))] pb-4 md:flex">
      <Link href="/" {...home} className={cn(railEntryClass(false), "mb-6")}>
        <BrandMark />
        <RailLabel>{SITE_NAME}</RailLabel>
      </Link>

      <nav className="flex flex-1 flex-col items-center gap-1">
        {links.map((item) => (
          <RailEntry key={item.to} item={item} active={item === current} />
        ))}

        <div className="mt-auto pt-6">
          {user ? (
            <NavLink
              href="/profile"
              {...account}
              active={current?.identityCard === true}
              className={({ isActive }) => railEntryClass(isActive)}
            >
              <Avatar user={user} className="rail-avatar" />
              <RailLabel>
                <span className="block">{user.display_name ?? user.email}</span>
                <span className="block font-normal capitalize opacity-75">
                  {t.roles[user.role]}
                </span>
              </RailLabel>
            </NavLink>
          ) : (
            <Link
              href="/login"
              {...account}
              data-guest-only
              className={railEntryClass(false, "text-fg-accent", true)}
            >
              <LogIn aria-hidden className="size-5" />
              <RailLabel captioned>{t.signIn}</RailLabel>
              <RailCaption>{t.signIn}</RailCaption>
            </Link>
          )}
        </div>
      </nav>
    </aside>
  );
}
