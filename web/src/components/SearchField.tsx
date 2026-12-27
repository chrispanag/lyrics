import { useCommon } from "@/i18n/common";
import { useRef, type InputHTMLAttributes } from "react";
import { Search, X } from "lucide-react";

import { fieldChrome } from "@/components/fieldStyles";
import { cn } from "@/lib/cn";

/**
 * The catalog's search box: the field, the icon inside it, and the way to empty
 * it.
 *
 * `text-base` is required: iOS Safari zooms the page when a field with smaller
 * text takes focus. The clear button is a 44px target.
 *
 * Not built on `<Input>`: its height and radius differ, and `cn` cannot override.
 *
 * `className` goes on the wrapper; left to `...rest` it would replace
 * `fieldClasses` on the input. `...rest` comes after the label and placeholder,
 * so callers can override them.
 */
const fieldClasses = cn(
  fieldChrome,
  // Drops the browser's own clear cross; see styles/index.css.
  "search-own-clear h-12 w-full rounded-card pl-10 pr-12 text-base",
);

/**
 * Marks the catalog's own field, which a phone's Search button focuses on
 * Browse rather than opening a second search over it (`BottomBar`).
 */
export const CATALOG_SEARCH_ATTRIBUTE = "data-catalog-search";

export function SearchField({
  value,
  onChange,
  className,
  ...rest
}: {
  value: string;
  /** The text, not the event. */
  onChange: (value: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const t = useCommon();
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className={cn("relative", className)}>
      <Search
        aria-hidden
        className="search-lens pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-fg-subtle"
      />
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(event) => {
          // Fetch the lyric renderer during the debounce on the first keystroke.
          if (!value) void import("./Snippet").catch(() => {});
          onChange(event.target.value);
        }}
        placeholder={t.searchPlaceholder}
        aria-label={t.searchSongs}
        className={fieldClasses}
        {...rest}
      />
      {/* Keep the icon mounted through the tap fade. Clearing disables the
          button immediately, including for keyboard and assistive tech. */}
      <button
        disabled={!value}
        aria-hidden={!value}
        type="button"
        onClick={() => {
          input.current?.focus();
          onChange("");
        }}
        aria-label={t.clearSearch}
        className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-fg-subtle hover:bg-subtle disabled:invisible"
      >
        <X aria-hidden className="turn-icon size-4" />
      </button>
    </div>
  );
}
