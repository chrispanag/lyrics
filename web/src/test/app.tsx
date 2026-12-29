import { CatalogHome, EmptyReadingPane } from "@/app/(shell)/(reader)/readingPane";
import { getURLFromRedirectError } from "next/dist/client/components/redirect";
import type { ComponentType, ReactNode } from "react";

import NotFound from "@/routes/NotFoundPage";
import { useMessages } from "@/i18n/client";
import { RouteParams, Redirect, usePathname } from "@/lib/navigation";
import { VerificationGate } from "@/routes/guards";
import { ListDetailPage } from "@/routes/ListDetailPage";
import { BrowsePage } from "@/routes/BrowsePage";
import { SongsPane } from "@/routes/SongsPane";
import { SongDetailPage } from "@/routes/SongDetailPage";
import { bestMatch } from "./match";

type Module = {
  default: ComponentType<{ children?: ReactNode; catalog?: ReactNode }>;
};

const pages = import.meta.glob<Module>("/src/app/**/page.tsx", { eager: true });
const defaults = import.meta.glob<Module>("/src/app/**/@*/default.tsx", { eager: true });
const layouts = import.meta.glob<Module>(["/src/app/**/layout.tsx", "!/src/app/layout.tsx"], {
  eager: true,
});

const SERVER_PAGES: Record<string, ReactNode> = {
  "/": <SongsPane catalog={<BrowsePage />} />,
  "/lists/:listId": <SongsPane list={<ListDetailPage />} />,
  "/songs/:id": <SongDetailPage />,
};

function folders(file: string): string[] {
  return file
    .replace(/^\/src\/app\//, "")
    .split("/")
    .slice(0, -1);
}

function isSlot(file: string): boolean {
  return file.includes("/@");
}

function patternOf(dirs: string[]): string {
  const parts = dirs
    .filter((dir) => !dir.startsWith("("))
    .map((dir) => dir.replace(/^\[(.+)\]$/, ":$1"));
  return `/${parts.join("/")}`;
}

const routes = Object.fromEntries(
  Object.entries(pages)
    .filter(([file]) => !isSlot(file))
    .map(([file, module]) => [patternOf(folders(file)), { file, module }]),
);

interface LayoutMatch {
  file: string;
  module: Module;
  dirs: string[];
}

function layoutsFor(file: string): LayoutMatch[] {
  const page = folders(file);
  return Object.entries(layouts)
    .map(([path, module]) => ({ file: path, dirs: folders(path), module }))
    .filter(({ dirs }) => dirs.every((dir, index) => page[index] === dir))
    .sort((a, b) => a.dirs.length - b.dirs.length);
}

function slotsFor(layout: LayoutMatch, pathname: string): Record<string, ReactNode> {
  const prefix = patternOf(layout.dirs);
  const pagesFor = (name: string) =>
    Object.entries(pages).flatMap(([file, module]) => {
      if (!isSlot(file)) return [];
      const dirs = folders(file);
      if (dirs[layout.dirs.length] !== `@${name}`) return [];
      if (!layout.dirs.every((dir, index) => dirs[index] === dir)) return [];
      const rest = patternOf(dirs.slice(layout.dirs.length + 1));
      const pattern = prefix === "/" ? rest : `${prefix}${rest === "/" ? "" : rest}`;
      return [{ pattern, module }];
    });

  const names = new Set<string>();
  for (const file of [...Object.keys(pages), ...Object.keys(defaults)]) {
    if (!isSlot(file)) continue;
    const dirs = folders(file);
    const slot = dirs[layout.dirs.length];
    if (!slot?.startsWith("@")) continue;
    if (!layout.dirs.every((dir, index) => dirs[index] === dir)) continue;
    names.add(slot.slice(1));
  }

  const props: Record<string, ReactNode> = {};
  for (const name of names) {
    const candidates = pagesFor(name);
    const match = bestMatch(
      candidates.map((candidate) => candidate.pattern),
      pathname,
    );
    const chosen = match && candidates.find((candidate) => candidate.pattern === match.pattern);
    if (chosen && match) {
      props[name] = render(match.pattern, chosen.module.default);
      continue;
    }
    const fallback = Object.entries(defaults).find(([file]) => {
      const dirs = folders(file);
      return (
        dirs[layout.dirs.length] === `@${name}` &&
        layout.dirs.every((dir, index) => dirs[index] === dir)
      );
    });
    if (!fallback) throw new Error(`No default for @${name} under ${layout.file}`);
    props[name] = render(prefix, fallback[1].default);
  }
  return props;
}

function isAsync(component: unknown): boolean {
  return typeof component === "function" && component.constructor.name === "AsyncFunction";
}

function render(pattern: string, page: Module["default"]): ReactNode {
  if (isAsync(page)) {
    const standIn = SERVER_PAGES[pattern];
    if (!standIn) throw new Error(`No stand-in in SERVER_PAGES for the async page at ${pattern}`);
    return standIn;
  }
  try {
    return (page as () => ReactNode)();
  } catch (caught) {
    const to = getURLFromRedirectError(caught as never);
    if (to) return <Redirect href={to} />;
    throw caught;
  }
}

export function TestApp() {
  return (
    <VerificationGate>
      <Route pathname={usePathname()} />
    </VerificationGate>
  );
}

function Route({ pathname }: { pathname: string }) {
  const t = useMessages();
  const match = bestMatch(Object.keys(routes), pathname);
  const route = match && routes[match.pattern];
  if (!match || !route) return <NotFound t={t} />;

  const page =
    match.pattern === "/" ? (
      <CatalogHome t={t} />
    ) : match.pattern === "/lists/:listId" ? (
      <EmptyReadingPane t={t} />
    ) : (
      render(match.pattern, route.module.default)
    );
  const tree = layoutsFor(route.file).reduceRight<ReactNode>((children, layout) => {
    const Layout = layout.module.default;
    return <Layout {...slotsFor(layout, pathname)}>{children}</Layout>;
  }, page);
  return (
    <RouteParams key={match.pattern} params={match.params}>
      {tree}
    </RouteParams>
  );
}
