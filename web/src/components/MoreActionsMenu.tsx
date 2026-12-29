"use client";

import { useMessages } from "@/i18n/client";
import {
  Children,
  type ComponentType,
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Ellipsis } from "lucide-react";

import { Button } from "./ui";
import { cn } from "@/lib/cn";

interface MenuContext {
  close: (fromPointer: boolean) => void;
}

const Menu = createContext<MenuContext | null>(null);

function itemsOf(menu: HTMLElement | null): HTMLElement[] {
  return [...(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
}

function anchorsSupported(): boolean {
  return typeof CSS !== "undefined" && CSS.supports?.("position-area: block-end") === true;
}

function placeUnanchored(menu: HTMLElement, trigger: HTMLElement) {
  const rect = trigger.getBoundingClientRect();
  menu.style.top = `${rect.bottom}px`;
  menu.style.right = `${document.documentElement.clientWidth - rect.right}px`;
}

export function MoreActionsMenu({
  disabled,
  children,
}: {
  disabled?: boolean;
  children: ReactNode;
}) {
  const t = useMessages();

  const [open, setOpen] = useState(false);
  const enterAt = useRef<"first" | "last" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const triggerId = `${id}-trigger`;
  const menuId = `${id}-menu`;
  const anchor = `--menu-${id.replace(/[^\w-]/g, "")}`;

  const show = (at: "first" | "last" | null) => {
    enterAt.current = at;
    setOpen(true);
  };

  const close = (fromPointer: boolean) => {
    trigger.current?.focus({ focusVisible: !fromPointer });
    setOpen(false);
  };

  useLayoutEffect(() => {
    const panel = menu.current;
    if (!open || !panel || !trigger.current) return;
    panel.showPopover?.();
    if (!anchorsSupported()) placeUnanchored(panel, trigger.current);
    const list = itemsOf(panel);
    const target = enterAt.current === "last" ? list.at(-1) : list[0];
    if (enterAt.current) target?.focus();
    enterAt.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (target: EventTarget | null) =>
      target instanceof Node &&
      !menu.current?.contains(target) &&
      !trigger.current?.contains(target);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target)) setOpen(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (outside(event.target)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.stopPropagation();
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      trigger.current?.focus();
      setOpen(false);
    };
    const anchored = anchorsSupported();
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Node && menu.current?.contains(event.target))) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    if (!anchored) document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
      if (!anchored) document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [open]);

  const onTriggerClick = (event: MouseEvent) => {
    if (open) {
      setOpen(false);
      return;
    }
    show(event.detail === 0 ? "first" : null);
  };

  const onTriggerKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const at = event.key === "ArrowDown" ? "first" : "last";
    if (!open) show(at);
    else
      itemsOf(menu.current)
        .at(at === "first" ? 0 : -1)
        ?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent) => {
    const list = itemsOf(menu.current);
    if (list.length === 0) return;
    const current = list.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "ArrowDown"
        ? (current + 1) % list.length
        : event.key === "ArrowUp"
          ? (current - 1 + list.length) % list.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? list.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    list[next]?.focus();
  };

  const hasItems = Children.toArray(children).length > 0;
  if (open && (disabled || !hasItems)) setOpen(false);

  if (!hasItems) return null;

  return (
    <Menu.Provider value={{ close }}>
      <Button
        ref={trigger}
        id={triggerId}
        variant="ghost"
        size="sm"
        disabled={disabled}
        aria-label={t.moreActions}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
        className={cn(open && "bg-muted text-fg")}
        style={{ anchorName: anchor }}
      >
        <Ellipsis aria-hidden className="size-4" />
      </Button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          popover="manual"
          role="menu"
          aria-labelledby={triggerId}
          onKeyDown={onMenuKeyDown}
          className={cn(
            "action-menu min-w-44 max-w-[calc(100vw-2rem)]",
            "rounded-control border border-line bg-surface p-1 text-fg shadow-popover",
          )}
          style={{ positionAnchor: anchor }}
        >
          {children}
        </div>
      )}
    </Menu.Provider>
  );
}

export function MenuItem({
  icon: Icon,
  danger,
  disabled,
  onSelect,
  children,
}: {
  icon: ComponentType<{ "aria-hidden"?: boolean; className?: string }>;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  const menu = useContext(Menu);
  if (!menu) throw new Error("MenuItem is used outside a MoreActionsMenu");
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={disabled}
      onClick={(event) => {
        menu.close(event.detail !== 0);
        onSelect();
      }}
      className={cn(
        "flex h-11 w-full items-center gap-3 rounded-compact px-3 text-left text-sm font-medium",
        "transition-colors focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-60",
        danger
          ? "text-fg-danger hover:bg-danger-subtle focus:bg-danger-subtle"
          : "hover:bg-subtle focus:bg-subtle",
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </button>
  );
}
