"use client";

import { Fragment, lazy, type ReactNode, Suspense } from "react";

import { ListSkeleton } from "@/components/ListBar";
import { listInView } from "@/lib/listContext";
import { usePathname, useSearchParams } from "@/lib/navigation";
import { usePageLoaded, useWarmModule } from "@/lib/usePageLoaded";

const loadBrowse = () => import("./BrowsePage").then((m) => ({ default: m.BrowsePage }));
const Browse = lazy(loadBrowse);
const List = lazy(() => import("./ListDetailPage").then((m) => ({ default: m.ListDetailPage })));

/**
 * The matched route supplies its pane for SSR. A soft navigation keeps the
 * slot, so a song opened from search can need the catalog in a list's slot,
 * or vice versa. Warm the catalog code without mounting or fetching rows.
 */
export function SongsPane({ list, catalog }: { list?: ReactNode; catalog?: ReactNode }) {
  const listId = listInView(usePathname(), useSearchParams());
  const loaded = usePageLoaded();
  useWarmModule(loadBrowse, loaded && !!list && !!listId);
  if (!catalog && !list && !loaded) return null;
  if (!listId) {
    return (
      catalog ?? (
        <Suspense fallback={null}>
          <Browse />
        </Suspense>
      )
    );
  }
  // An open sheet or copy error belongs to one list only.
  return (
    <Fragment key={listId}>
      {list ?? (
        <Suspense fallback={<ListSkeleton />}>
          <List />
        </Suspense>
      )}
    </Fragment>
  );
}
