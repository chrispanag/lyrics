"use client";

import { ArrowRight } from "lucide-react";
import { Masthead } from "@/components/ReaderSplit";
import { Wordmark } from "@/components/Wordmark";
import { titleFace } from "@/components/textStyles";
import { catalogView, isCatalogHome } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { useSearchParams } from "@/lib/navigation";
import { HOME_TITLE } from "@/lib/searchMetadata";

export function HomeIntro({ fallback }: { fallback: React.ReactNode }) {
  const view = catalogView(useSearchParams());
  if (!isCatalogHome(view))
    return <div className="hidden @3xl/app:flex @3xl/app:flex-1">{fallback}</div>;

  return (
    <Masthead home>
      <HomeCopy heading />
    </Masthead>
  );
}

// Keep the mobile layout stable when a typed query takes over the h1.
export function HomeCopy({ heading = false }: { heading?: boolean }) {
  const Heading = heading ? "h1" : "p";
  return (
    <div className="pt-7 @3xl/app:px-8 @3xl/app:py-12 @3xl/app:text-center">
      <Wordmark size="lg" />
      <Heading lang="el" className={cn(titleFace, "mt-3 text-3xl @3xl/app:mt-7 @3xl/app:text-5xl")}>
        {HOME_TITLE}
      </Heading>
      <p
        lang="el"
        className="mt-2 max-w-md text-pretty text-sm leading-relaxed text-fg-muted @3xl/app:mx-auto @3xl/app:mt-5 @3xl/app:text-base"
      >
        Αναζητήστε ένα τραγούδι με τον τίτλο του, το όνομα του καλλιτέχνη ή έναν στίχο που θυμάστε.
      </p>
      {heading && (
        <a
          href="/catalog"
          className="mt-7 hidden items-center gap-2 rounded-full bg-accent-subtle px-5 py-3 text-sm font-medium text-fg-accent-subtle hover:underline @3xl/app:inline-flex"
        >
          Explore the catalog <ArrowRight aria-hidden className="size-4" />
        </a>
      )}
    </div>
  );
}
