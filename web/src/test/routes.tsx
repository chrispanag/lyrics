import type { ReactNode } from "react";

import { RouteParams, useCurrentHref, usePathname } from "@/lib/navigation";
import { bestMatch } from "./match";

export function TestRoutes({ routes }: { routes: Record<string, ReactNode> }) {
  const match = bestMatch(Object.keys(routes), usePathname());
  if (!match) return null;
  return (
    <RouteParams key={match.pattern} params={match.params}>
      {routes[match.pattern]}
    </RouteParams>
  );
}

export function CurrentAddress({ label = "Now at" }: { label?: string }) {
  return (
    <p data-testid="location">
      {label} {useCurrentHref()}
    </p>
  );
}
