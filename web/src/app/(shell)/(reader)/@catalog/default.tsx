"use client";

import { lazy, Suspense } from "react";

// Only a direct song link uses this slot. A phone may never show it, so
// keep the catalog off the song's initial download. Catalog and list pages
// still render their own slots on the server.
const SongsPane = lazy(() => import("@/routes/SongsPane").then((m) => ({ default: m.SongsPane })));

export default function SongsBesideSong() {
  return (
    <Suspense fallback={null}>
      <SongsPane />
    </Suspense>
  );
}
