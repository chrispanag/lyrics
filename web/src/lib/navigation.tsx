import {
  type ComponentPropsWithoutRef,
  type ComponentType,
  createContext,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type ReadonlySearchParams = Omit<URLSearchParams, "append" | "delete" | "set" | "sort">;

export type BackendLinkProps = Omit<ComponentPropsWithoutRef<"a">, "href"> & {
  href: string;
  replace: boolean;
  prefetch?: false | undefined;
};

export interface NavigationBackend {
  pathname: string;
  searchParams: ReadonlySearchParams;
  params: Readonly<Record<string, string | string[] | undefined>>;
  push(href: string): void;
  replace(href: string): void;
  back(): void;
  liveHref(): string;
  writeSearch(href: string, options: { replace: boolean }): void;
  prefetch(href: string): void;
  refresh(): void;
  historyEntry?(key?: string): { key: string; index: number } | undefined;
  Link: ComponentType<BackendLinkProps>;
}

const BackendContext = createContext<NavigationBackend | null>(null);

function useBackend(): NavigationBackend {
  const backend = useContext(BackendContext);
  if (!backend) {
    throw new Error("No router: mount NavigationProvider (the app) or TestRouter (specs).");
  }
  return backend;
}

export function usePathname(): string {
  return useBackend().pathname;
}

export function useSearchParams(): ReadonlySearchParams {
  return useBackend().searchParams;
}

export function useCurrentHref(): string {
  const { pathname, searchParams } = useBackend();
  return withSearch(pathname, searchParams.toString());
}

export function useParams<T extends Record<string, string>>(): Partial<T> {
  return useBackend().params as Partial<T>;
}

export function useSetSearchParams(): (
  edit: (next: URLSearchParams) => void,
  options?: { replace?: boolean },
) => void {
  const { liveHref, writeSearch } = useBackend();
  return (edit, options = {}) => {
    const { pathname, searchParams: next } = new URL(liveHref(), ORIGIN);
    edit(next);
    writeSearch(withSearch(pathname, next.toString()), { replace: Boolean(options.replace) });
  };
}

export interface Router {
  push(href: string): void;
  replace(href: string): void;
  back(fallback: string): void;
  canGoBack(): boolean;
  prefetch(href: string): void;
  refresh(): void;
}

export function useRouter(): Router {
  const { push, replace, back, refresh, prefetch } = useBackend();
  const { noteNavigation, canGoBack } = useContext(HistoryContext);

  return useMemo(() => {
    const replaceWith = (href: string) => {
      noteNavigation(href, "replace");
      replace(href);
    };
    return {
      push(href) {
        if (noteNavigation(href, "push")) replace(href);
        else push(href);
      },
      replace: replaceWith,
      back(fallback) {
        if (canGoBack()) back();
        else replaceWith(fallback);
      },
      canGoBack,
      refresh,
      prefetch,
    };
  }, [push, replace, back, refresh, prefetch, noteNavigation, canGoBack]);
}

export function useNavigationKey(): string {
  return `${useCurrentHref()}#${useContext(HistoryContext).revisits}`;
}

type LinkProps = Omit<ComponentPropsWithoutRef<"a">, "href"> & {
  href: string;
  replace?: boolean | undefined;
  prefetch?: false | undefined;
  onShowing?: (() => void) | undefined;
};

export function Link({ href, replace, onClick, onShowing, ...rest }: LinkProps) {
  const { Link: BackendLink } = useBackend();
  const { noteNavigation } = useContext(HistoryContext);
  const same = sameAddress(href, useCurrentHref());

  const onPress = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || !isPlainClick(event)) return;
    if (same && onShowing) {
      event.preventDefault();
      onShowing();
      return;
    }
    noteNavigation(href, replace ? "replace" : "push");
  };

  return <BackendLink href={href} replace={Boolean(replace) || same} onClick={onPress} {...rest} />;
}

function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  const target = event.currentTarget.getAttribute("target");
  return (
    event.button === 0 &&
    !(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) &&
    (!target || target === "_self")
  );
}

export function pathMatches(pathname: string, href: string): boolean {
  const here = pathname.toLowerCase();
  const to = href.toLowerCase();
  if (here === to) return true;
  return to !== "/" && here.startsWith(`${to}/`);
}

export function NavLink({
  href,
  className,
  active,
  ...rest
}: Omit<LinkProps, "className"> & {
  className: (state: { isActive: boolean }) => string;
  active?: boolean | undefined;
}) {
  const matched = pathMatches(usePathname(), href);
  const isActive = active ?? matched;
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={className({ isActive })}
      {...rest}
    />
  );
}

export function Redirect({ href }: { href: string }) {
  const { replace } = useRouter();
  useEffect(() => replace(href), [replace, href]);
  return null;
}

interface HistoryState {
  noteNavigation(href: string, kind: "push" | "replace"): boolean;
  canGoBack(): boolean;
  revisits: number;
}

const HistoryContext = createContext<HistoryState>({
  noteNavigation: () => false,
  canGoBack: () => false,
  revisits: 0,
});

export function NavigationProvider({
  backend,
  entriesBehind = false,
  children,
}: {
  backend: NavigationBackend;
  entriesBehind?: boolean;
  children: ReactNode;
}) {
  const here = withSearch(backend.pathname, backend.searchParams.toString());
  const hereRef = useRef(here);
  const movedRef = useRef(entriesBehind);
  const [revisits, setRevisits] = useState(0);
  const { historyEntry } = backend;
  const firstKeyRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    hereRef.current = here;
  }, [here]);

  useEffect(() => {
    firstKeyRef.current ??= historyEntry?.()?.key;
  }, [historyEntry]);

  useEffect(() => {
    const moved = () => {
      movedRef.current = true;
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);

  const noteNavigation = useCallback((href: string, kind: "push" | "replace") => {
    const same = sameAddress(href, hereRef.current);
    if (same) setRevisits((count) => count + 1);
    else if (kind === "push") movedRef.current = true;
    return same;
  }, []);

  const canGoBack = useCallback(() => {
    const firstKey = firstKeyRef.current;
    const now = firstKey === undefined ? undefined : historyEntry?.();
    if (firstKey === undefined || !now) return movedRef.current;
    return now.index > (historyEntry?.(firstKey)?.index ?? 0);
  }, [historyEntry]);

  const value = useMemo(
    () => ({ noteNavigation, canGoBack, revisits }),
    [noteNavigation, canGoBack, revisits],
  );
  return (
    <BackendContext.Provider value={backend}>
      <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>
    </BackendContext.Provider>
  );
}

export function RouteParams({
  params,
  children,
}: {
  params: Record<string, string>;
  children: ReactNode;
}) {
  const backend = useBackend();
  const value = useMemo(() => ({ ...backend, params }), [backend, params]);
  return <BackendContext.Provider value={value}>{children}</BackendContext.Provider>;
}

interface MemoryHistory {
  entries: URL[];
  index: number;
}

function resolve(href: string, current: URL | undefined): URL {
  return new URL(href, current ?? ORIGIN);
}

const ORIGIN = "http://app.invalid";

function showing({ entries, index }: MemoryHistory): URL {
  return entries[index] ?? new URL(ORIGIN);
}

export function TestRouter({ entries, children }: { entries: string[]; children: ReactNode }) {
  const [history, setHistory] = useState<MemoryHistory>(() => {
    const urls: URL[] = [];
    for (const entry of entries) urls.push(resolve(entry, urls.at(-1)));
    return { entries: urls, index: urls.length - 1 };
  });

  const live = useRef(history);
  const move = useCallback((change: (current: MemoryHistory) => MemoryHistory) => {
    live.current = change(live.current);
    setHistory(live.current);
  }, []);

  const push = useCallback(
    (href: string) =>
      move(({ entries: urls, index }) => ({
        entries: [...urls.slice(0, index + 1), resolve(href, urls[index])],
        index: index + 1,
      })),
    [move],
  );
  const replace = useCallback(
    (href: string) =>
      move(({ entries: urls, index }) => ({
        entries: urls.map((url, at) => (at === index ? resolve(href, url) : url)),
        index,
      })),
    [move],
  );
  const back = useCallback(
    () =>
      move((current) => (current.index > 0 ? { ...current, index: current.index - 1 } : current)),
    [move],
  );
  const liveHref = useCallback(() => {
    const { pathname, search } = showing(live.current);
    return pathname + search;
  }, []);

  const { pathname, search } = showing(history);
  const backend = useMemo<NavigationBackend>(
    () => ({
      pathname,
      searchParams: new URLSearchParams(search),
      params: {},
      push,
      replace,
      back,
      liveHref,
      writeSearch: (href, options) => (options.replace ? replace(href) : push(href)),
      refresh: () => {},
      prefetch: () => {},
      Link: MemoryLink,
    }),
    [pathname, search, push, replace, back, liveHref],
  );

  return (
    <NavigationProvider backend={backend} entriesBehind={entries.length > 1}>
      {children}
    </NavigationProvider>
  );
}

function MemoryLink({ href, replace, prefetch: _prefetch, onClick, ...rest }: BackendLinkProps) {
  const backend = useBackend();
  return (
    <a
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        event.preventDefault();
        if (replace) backend.replace(href);
        else backend.push(href);
      }}
      {...rest}
    />
  );
}

function withSearch(pathname: string, search: string): string {
  return search ? `${pathname}?${search}` : pathname;
}

function sameAddress(href: string, current: string): boolean {
  const a = new URL(href, ORIGIN + current);
  const b = new URL(current, ORIGIN);
  return a.pathname === b.pathname && a.search === b.search;
}
