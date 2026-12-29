import { useMessages } from "@/i18n/client";
import { useEffect, useId, useRef, useState } from "react";

import { usePeople } from "@/api/hooks";
import { litFill } from "@/components/cardStyles";
import { Input } from "@/components/ui";
import { useDebounced } from "@/lib/useDebounced";
import { cn } from "@/lib/cn";

export interface PersonSelection {
  personId?: string;
  name: string;
}

export function PersonAutocomplete({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: PersonSelection;
  onChange: (selection: PersonSelection) => void;
  placeholder?: string;
  label: string;
}) {
  const t = useMessages();

  const inputId = useId();
  const listId = `${inputId}-suggestions`;

  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const blurTimer = useRef<number | undefined>(undefined);

  const query = useDebounced(value.name, 200);
  const { data } = usePeople(query, {
    enabled: open && query.trim().length > 0,
    placeholderData: (previous) => previous,
  });
  const suggestions = query.trim() ? (data?.data ?? []) : [];
  const listShown = open && suggestions.length > 0;
  const activePerson = listShown && highlighted >= 0 ? suggestions[highlighted] : undefined;
  const activeId = activePerson ? optionId(listId, highlighted) : undefined;

  useEffect(() => {
    if (highlighted < 0) return;
    document.getElementById(optionId(listId, highlighted))?.scrollIntoView?.({ block: "nearest" });
  }, [highlighted, listId]);

  const close = () => {
    setOpen(false);
    setHighlighted(-1);
  };

  const select = (person: { id: string; name: string }) => {
    onChange({ personId: person.id, name: person.name });
    close();
  };

  return (
    <div className="relative">
      <Input
        id={inputId}
        aria-label={label}
        role="combobox"
        aria-expanded={listShown}
        aria-controls={listShown ? listId : undefined}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        value={value.name}
        onChange={(event) => {
          onChange({ name: event.target.value });
          setOpen(true);
          setHighlighted(-1);
        }}
        onFocus={() => {
          clearTimeout(blurTimer.current);
          setOpen(true);
        }}
        onBlur={() => {
          blurTimer.current = window.setTimeout(close, 150);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (activePerson) select(activePerson);
            else close();
            return;
          }

          if (!open || suggestions.length === 0) return;

          if (event.key === "ArrowDown") {
            event.preventDefault();
            setHighlighted((index) => (index + 1) % suggestions.length);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setHighlighted((index) => (index - 1 + suggestions.length) % suggestions.length);
          } else if (event.key === "Escape") {
            close();
          }
        }}
      />

      {listShown && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-dropdown mt-1 max-h-56 w-full overflow-y-auto rounded-control border border-line-strong bg-surface py-1 shadow-popover"
        >
          {suggestions.map((person, index) => (
            <li key={person.id} role="presentation">
              <button
                id={optionId(listId, index)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === highlighted}
                onMouseDown={() => {
                  clearTimeout(blurTimer.current);
                  select(person);
                }}
                className={cn(
                  "flex w-full items-center justify-between px-3 py-2 text-left text-sm",
                  litFill(index === highlighted),
                )}
              >
                <span className="truncate">{person.name}</span>
                {person.song_count !== undefined && person.song_count > 0 && (
                  <span className="ml-2 shrink-0 text-xs text-fg-tertiary">
                    <span aria-hidden>{person.song_count}</span>
                    <span className="sr-only">{t.songCount(person.song_count)}</span>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function optionId(base: string, index: number): string {
  return `${base}-option-${index}`;
}
