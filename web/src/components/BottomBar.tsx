"use client";

import { useCommon } from "@/i18n/common";
import { ChevronUp, Search } from "lucide-react";
import { lazy, Suspense, useContext, useEffect, useRef, useState } from "react";

import { UserContext } from "@/auth/context";
import { Avatar } from "@/components/Avatar";
import { CATALOG_SEARCH_ATTRIBUTE } from "@/components/SearchField";
import { currentEntry, type NavItem, offeredEntries, useNavPrefetch } from "@/components/navItems";

import { tabLabelText } from "@/components/textStyles";
import { Sheet } from "@/components/ui";
import { listInView, songRefFromPath } from "@/lib/listContext";
import { cn } from "@/lib/cn";
import { NavLink, useNavigationKey, usePathname, useSearchParams } from "@/lib/navigation";
import type { User } from "@/lib/types";
import { revealChrome, scrollToTop, useChromeScroll } from "@/lib/scrollChrome";
import { usePageLoaded } from "@/lib/usePageLoaded";

const ReaderLocation = lazy(() => import("./ReaderLocation"));

const loadSearch = () => import("./SongSearch").then((m) => ({ default: m.SongSearchBox }));
const SongSearchBox = lazy(loadSearch);

export function BottomBar() {
  const t = useCommon();
  const user = useContext(UserContext);
  const pathname = usePathname();
  const loaded = usePageLoaded();
  const browse = pathname === "/";
  useEffect(() => {
    if (!loaded || browse) return;
    const phone = window.matchMedia("(width < 48rem)");
    function warm() {
      if (phone.matches) void loadSearch().catch(() => {});
    }
    warm();
    phone.addEventListener("change", warm);
    return () => phone.removeEventListener("change", warm);
  }, [loaded, browse]);
  const params = useSearchParams();
  const current = currentEntry(pathname, params, user, { phone: true });
  const tabLabel = <span className="truncate">{current && t[current.label]}</span>;
  const navigationKey = useNavigationKey();
  const [searching, setSearching] = useState(false);
  const { barRef, navRef, faceRef } = usePillScale();
  useChromeScroll(barRef);

  const [searchedAt, setSearchedAt] = useState(navigationKey);
  if (searchedAt !== navigationKey) {
    setSearchedAt(navigationKey);
    setSearching(false);
  }

  const tabs = offeredEntries(user, { phone: true });

  const search = () => {
    const field = browse
      ? document.querySelector<HTMLInputElement>(`[${CATALOG_SEARCH_ATTRIBUTE}]`)
      : null;
    if (!field) {
      setSearching(true);
      return;
    }
    revealChrome();
    field.focus();
  };

  return (
    <>
      <div
        ref={barRef}
        className="bottom-bar chrome-follows pointer-events-none fixed inset-x-0 bottom-0 z-sticky flex justify-center px-4 pb-(--bottom-bar-gap) md:hidden"
      >
        <nav
          ref={navRef}
          aria-label={t.navigation}
          onFocus={revealChrome}
          className="bottom-bar-tabs flex w-full max-w-md p-1 shadow-popover"
        >
          <div className="bottom-bar-row relative flex min-w-0 flex-1 items-stretch gap-1">
            <LitTabMark
              key={tabs.length}
              index={current ? tabs.indexOf(current) : -1}
              count={tabs.length + 1}
            />
            {tabs.map((item) => (
              <BarTab key={item.to} item={item} user={user} active={item === current} />
            ))}
            <button type="button" onClick={search} className={cn(tabChrome, idleTab)}>
              <Search aria-hidden className="tab-icon size-5" />
              {t.search}
            </button>
          </div>
        </nav>

        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={revealChrome}
          className="bottom-bar-pill group absolute inset-x-0 bottom-[calc(var(--bottom-bar-gap)-(--spacing(2)))] mx-auto flex h-11 w-fit max-w-[75%] px-2 pt-3 pb-2"
        >
          <span
            ref={faceRef}
            className={cn(
              "bottom-bar-pill-face relative flex h-6 min-w-0 rounded-full px-2.5 text-xs leading-none font-medium text-fg-secondary",
              "motion-safe:transition-[scale] motion-safe:group-active:scale-95",
            )}
          >
            <span className="bottom-bar-pill-words relative flex min-w-0 items-center gap-1">
              {loaded && (songRefFromPath(pathname) || listInView(pathname, params)) ? (
                <Suspense fallback={tabLabel}>
                  <ReaderLocation entry={current} />
                </Suspense>
              ) : (
                tabLabel
              )}
              <ChevronUp aria-hidden className="size-3.5 shrink-0 text-fg-tertiary" />
            </span>
          </span>
        </button>
      </div>

      {searching && (
        <Sheet open onClose={() => setSearching(false)} title={t.search} fullScreen>
          <Suspense fallback={t.loading}>
            <SongSearchBox variant="sheet" autoFocus onEscape={() => setSearching(false)} />
          </Suspense>
        </Sheet>
      )}
    </>
  );
}

function usePillScale() {
  const barRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const faceRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    const nav = navRef.current;
    const face = faceRef.current;
    if (!bar || !nav || !face) return;
    const measure = () => {
      if (!nav.offsetWidth || !nav.offsetHeight) return;
      bar.style.setProperty("--pill-sx", String(face.offsetWidth / nav.offsetWidth));
      bar.style.setProperty("--pill-sy", String(face.offsetHeight / nav.offsetHeight));
      bar.style.setProperty("--bar-height", `${nav.offsetHeight}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(face);
    return () => observer.disconnect();
  }, []);
  return { barRef, navRef, faceRef };
}

const idleTab =
  "text-fg-tertiary hover:bg-subtle active:bg-subtle motion-safe:pointer-fine:active:scale-95";

const tabChrome = cn(
  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 transition",
  tabLabelText,
);

function LitTabMark({ index, count }: { index: number; count: number }) {
  const [at, setAt] = useState(Math.max(index, 0));
  if (index >= 0 && index !== at) setAt(index);
  const gap = "var(--spacing)";
  return (
    <span
      aria-hidden
      className={cn(
        "bottom-bar-mark absolute inset-y-0 left-0 rounded-full bg-accent-subtle",
        "motion-safe:transition-[translate,opacity] motion-safe:duration-(--duration-chrome) motion-safe:ease-chrome",
        index < 0 && "opacity-0",
      )}
      style={{
        width: `calc((100% - ${count - 1} * ${gap}) / ${count})`,
        translate: `calc(${at} * (100% + ${gap}))`,
      }}
    />
  );
}

function BarTab({ item, user, active }: { item: NavItem; user: User | null; active: boolean }) {
  const t = useCommon();
  const intent = useNavPrefetch(item.to, item.warmsLists);
  const Icon = item.barIcon ?? item.icon;

  return (
    <NavLink
      href={item.to}
      active={active}
      onShowing={scrollToTop}
      {...intent}
      className={({ isActive }) => cn(tabChrome, isActive ? "text-fg-accent-subtle" : idleTab)}
    >
      {item.identityCard && user ? (
        <Avatar user={user} size="xs" className="tab-icon" />
      ) : (
        <Icon aria-hidden className="tab-icon size-5" />
      )}
      <span className="max-w-full truncate">{t[item.label]}</span>
    </NavLink>
  );
}
