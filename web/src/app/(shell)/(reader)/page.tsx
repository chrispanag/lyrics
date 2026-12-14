import { HomeIntro } from "@/components/HomeIntro";
import { linkClasses } from "@/components/textStyles";
import { EmptyReadingPane } from "./readingPane";
export { generateMetadata } from "./catalogPage";

// Only in the empty desktop pane. Keep the prompt centered and the reader
// and phone layouts clear of secondary navigation.
export default function CatalogHome() {
  return (
    <div className="flex min-h-0 flex-1 flex-col @3xl/app:overflow-y-auto">
      <HomeIntro fallback={<EmptyReadingPane />} />
      <footer className="hidden justify-center gap-5 py-4 text-xs @3xl/app:flex">
        <a className={linkClasses("quiet")} href="/about">
          About
        </a>
        <a className={linkClasses("quiet")} href="/privacy">
          Privacy
        </a>
        <a className={linkClasses("quiet")} href="/developers">
          API docs
        </a>
      </footer>
    </div>
  );
}
