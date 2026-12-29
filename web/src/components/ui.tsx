"use client";

import { useCommon } from "@/i18n/common";
import { type ComponentProps, createContext, type ReactNode, useContext, useId } from "react";
import { ChevronDown, LoaderCircle, X } from "lucide-react";

import { buttonClasses, type ButtonSize, type ButtonVariant } from "./buttonStyles";
import { fieldChrome } from "@/components/fieldStyles";
import { sectionLabel } from "@/components/textStyles";
import { cn } from "@/lib/cn";
import { useDialog } from "@/lib/modal";

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean | undefined;
}

export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={buttonClasses(variant, size, className)}
      {...props}
    >
      {loading && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

const fieldLayout = "rounded-control";

const FieldDescription = createContext<{ by: string | undefined; invalid: boolean }>({
  by: undefined,
  invalid: false,
});

function useFieldAttributes(own: string | undefined) {
  const { by: field, invalid } = useContext(FieldDescription);
  const ids = new Set([field, ...(own?.split(/\s+/) ?? [])].filter(Boolean));
  return {
    "aria-describedby": ids.size > 0 ? [...ids].join(" ") : undefined,
    ...(invalid && { "aria-invalid": true }),
  };
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(fieldChrome, fieldLayout, "h-11 w-full px-3", className)}
      {...props}
      {...useFieldAttributes(props["aria-describedby"])}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(fieldChrome, fieldLayout, "w-full px-3 py-2.5", className)}
      {...props}
      {...useFieldAttributes(props["aria-describedby"])}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <div className={cn("relative", className)}>
      <select
        className={cn(
          fieldChrome,
          fieldLayout,
          "peer h-11 w-full appearance-none pl-3 pr-9 [text-transform:inherit]",
        )}
        {...props}
        {...useFieldAttributes(props["aria-describedby"])}
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted peer-disabled:opacity-50"
      />
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
}) {
  const described = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className={cn(sectionLabel, "block")}>
        {label}
      </label>
      <Described by={described} invalid={Boolean(error)}>
        {children}
      </Described>
      {hint && !error && (
        <p id={`${htmlFor}-hint`} className="text-xs text-fg-muted">
          {hint}
        </p>
      )}
      {error && <FieldError id={`${htmlFor}-error`}>{error}</FieldError>}
    </div>
  );
}

export function Described({
  by,
  children,
  invalid = false,
}: {
  by: string | undefined;
  children: ReactNode;
  invalid?: boolean;
}) {
  return <FieldDescription value={{ by, invalid }}>{children}</FieldDescription>;
}

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-xs font-medium text-fg-danger">
      {children}
    </p>
  );
}

export function Chip({
  children,
  onRemove,
  active,
  onClick,
}: {
  children: ReactNode;
  onRemove?: () => void;
  active?: boolean;
  onClick?: () => void;
}) {
  const t = useCommon();

  const classes = cn(
    "inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm transition-colors",
    active ? "bg-accent text-fg-on-fill" : "bg-muted text-fg-secondary",
    onClick && "cursor-pointer hover:opacity-80",
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={Boolean(active)} className={classes}>
        {children}
      </button>
    );
  }

  return (
    <span className={classes}>
      {children}
      {onRemove && (
        <button
          type="button"
          aria-label={t.removeFilter}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          className="-mr-1 rounded-full p-0.5 hover:bg-current/10"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      )}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  const t = useCommon();

  return (
    <div role="status" aria-live="polite" className={cn("flex justify-center py-8", className)}>
      <LoaderCircle aria-hidden className="size-6 animate-spin text-fg-subtle" />
      <span className="sr-only">{t.loading}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-compact bg-muted", className)} />;
}

export function Skeletons({
  count,
  className,
  stackClassName = "space-y-3",
}: {
  count: number;
  className: string;
  stackClassName?: string;
}) {
  return (
    <div className={stackClassName}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className={className} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string | undefined;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      {icon && <div className="text-fg-subtle">{icon}</div>}
      <h2 className="text-lg font-semibold text-fg">{title}</h2>
      {description && <p className="max-w-sm text-sm text-fg-muted">{description}</p>}
      {action}
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-sm text-fg-secondary">
      {children}
    </p>
  );
}

export function Tally({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <p className={cn("text-sm text-fg-muted", className)} aria-live="polite">
      {children}
    </p>
  );
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-control border border-line-danger bg-danger-subtle px-4 py-3 text-sm text-fg-danger-subtle"
    >
      {children}
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  fullScreen,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  fullScreen?: boolean;
  children: ReactNode;
}) {
  const t = useCommon();

  const [dialog, shown] = useDialog({ open, onClose });
  const titleId = useId();

  return (
    <dialog
      {...dialog}
      aria-labelledby={titleId}
      className={cn(
        "dialog-viewport border-0 p-0 text-inherit backdrop:bg-scrim backdrop:backdrop-blur-sm",
        "reduced-transparency:backdrop:backdrop-blur-none",
        "backdrop:transition-opacity backdrop:duration-200 backdrop:starting:opacity-0",
      )}
    >
      <div className="dialog-track">
        <div data-dialog-dismiss aria-hidden />
        <div
          className={cn(
            "sticky bottom-0 mt-auto flex w-full flex-col bg-surface",
            "transition-[translate,scale,opacity] duration-250 ease-out",
            fullScreen
              ? "h-dvh pt-safe starting:opacity-0"
              : cn(
                  "max-h-[85dvh] rounded-t-sheet shadow-sheet",
                  "sm:mx-auto sm:my-auto sm:max-w-lg sm:rounded-sheet",
                  "starting:[translate:0_100%] sm:starting:[translate:0_--spacing(2)]",
                  "sm:starting:scale-95 sm:starting:opacity-0",
                ),
          )}
        >
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="rounded-full p-2 text-fg-muted hover:bg-subtle"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(--spacing(4),env(safe-area-inset-bottom))]">
            {shown && children}
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function ConfirmSheet({
  open,
  onClose,
  title,
  children,
  confirmLabel,
  pending,
  error,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  pending?: boolean;
  error?: string | undefined;
  onConfirm: () => void;
}) {
  const t = useCommon();

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="text-sm text-fg-tertiary">{children}</div>
      {error && (
        <div className="mt-4">
          <ErrorMessage>{error}</ErrorMessage>
        </div>
      )}
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button variant="danger" className="flex-1" loading={pending} onClick={onConfirm}>
          {confirmLabel ?? t.delete}
        </Button>
      </div>
    </Sheet>
  );
}
