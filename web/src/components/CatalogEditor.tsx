"use client";

import { lazy, Suspense } from "react";

import { useAuth } from "@/auth/useAuth";
import { hasRole, type Person, type Genre } from "@/lib/types";
import { usePageLoaded } from "@/lib/usePageLoaded";

export type CatalogEditorTarget =
  | { person: Person; genre?: never; compact?: never }
  | { genre: Genre; person?: never; compact?: boolean };

const Control = lazy(() => import("./CatalogEditorControl"));

/** Keep forms and image conversion off public artist and genre pages. */
export function CatalogEditor(target: CatalogEditorTarget) {
  const { user, loading } = useAuth();
  const loaded = usePageLoaded();
  if (!loaded || loading || !hasRole(user?.role, "admin")) return null;
  return (
    <Suspense fallback={null}>
      <Control {...target} />
    </Suspense>
  );
}
