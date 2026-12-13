import { linkClasses } from "@/components/textStyles";
import { EmptyReadingPane } from "./readingPane";
export { generateMetadata } from "./catalogPage";

// Only in the empty desktop pane. Keep the prompt centered and the reader
// and phone layouts clear of secondary navigation.
export default function CatalogHome() {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <EmptyReadingPane />
      <footer className="absolute inset-x-0 bottom-4 flex justify-center gap-5 text-xs [@media(max-height:28rem)]:hidden">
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
