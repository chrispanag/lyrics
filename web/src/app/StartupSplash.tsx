import { useEffect } from "react";

import { useAuth } from "@/auth/useAuth";
import { BrandIcon } from "@/components/brandIcon";
import { SITE_NAME } from "@/lib/site";

import { STARTUP_ATTRIBUTE } from "./startup";

function Wave() {
  return (
    <span className="startup-wave flex items-center gap-1">
      <span className="h-1" />
      <span className="h-3" />
      <span className="h-6" />
      <span className="h-4" />
      <span className="h-8" />
      <span className="h-3" />
    </span>
  );
}

export function StartupSplash() {
  const { loading } = useAuth();

  useEffect(() => {
    if (!loading) {
      document.documentElement.removeAttribute(STARTUP_ATTRIBUTE);
      performance.mark("songfolio-session-ready");
    }
  }, [loading]);

  return (
    <div
      className="startup-splash fixed inset-0 z-floating grid place-items-center bg-surface"
      aria-hidden={!loading}
    >
      <progress className="sr-only" aria-label={`Loading ${SITE_NAME}`} />
      <div aria-hidden className="flex flex-col items-center gap-4">
        <div className="flex items-center gap-3 text-accent">
          <Wave />
          <BrandIcon className="size-16" strokeWidth={1.5} />
          <Wave />
        </div>
        <span className="text-2xl font-semibold tracking-tight">{SITE_NAME}</span>
      </div>
    </div>
  );
}
