import { useCommon } from "@/i18n/common";
import { useRef, type InputHTMLAttributes } from "react";
import { Search, X } from "lucide-react";

import { fieldChrome } from "@/components/fieldStyles";
import { cn } from "@/lib/cn";

const fieldClasses = cn(
  fieldChrome,
  "search-own-clear h-12 w-full rounded-card pl-10 pr-12 text-base",
);

export const CATALOG_SEARCH_ATTRIBUTE = "data-catalog-search";

export function SearchField({
  value,
  onChange,
  className,
  ...rest
}: {
  value: string;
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
          if (!value) void import("./Snippet").catch(() => {});
          onChange(event.target.value);
        }}
        placeholder={t.searchPlaceholder}
        aria-label={t.searchSongs}
        className={fieldClasses}
        {...rest}
      />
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
