export const songStack = "space-y-1";

export const searchMatch = "bg-transparent font-semibold text-fg-accent-subtle";

export const songRowInset = "px-3";
export const songStackBleed = "-mx-3";
export const songStackBleedStart = "-ms-3";

export function litFill(lit: boolean): string {
  return lit ? "bg-accent-subtle" : "hover:bg-subtle";
}

export const cardChrome = "rounded-card border border-line";

export const sheetChrome =
  "@3xl/app:rounded-card @3xl/app:sheet-surface @3xl/app:shadow-raised @3xl/app:ring-1 @3xl/app:ring-line forced-colors:@3xl/app:border";

export const sheetFrame = "@3xl/app:py-(--sheet-inset) @3xl/app:pr-(--sheet-inset)";

export const panelChrome = "rounded-card bg-panel p-4";

export const cardHover = "transition-colors hover:border-line-accent hover:bg-accent-subtle";

export const tagChrome = "rounded-full bg-subtle px-2 py-0.5 text-xs text-fg-tertiary";

export const tagLinkChrome =
  "inline-block rounded-full bg-subtle px-2.5 py-1 text-xs text-fg-tertiary transition-colors hover:bg-muted hover:text-fg-secondary";
