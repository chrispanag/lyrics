import { cn } from "@/lib/cn";

export const sectionLabel = "text-sm font-medium text-fg-secondary";

export const titleFace = "font-lyrics font-semibold leading-tight text-balance break-words";

export const subtitleFace = "mt-1 font-lyrics italic text-fg-muted";

export const pageTitle = cn(titleFace, "text-3xl");

export const pageSubtitle = cn(subtitleFace, "text-lg");

export const tabLabelText = "text-[11px] leading-tight font-medium";

export type LinkTone = "accent" | "muted" | "quiet";

const linkTones: Record<LinkTone, string> = {
  accent: "font-medium text-fg-accent",
  muted: "font-medium text-fg-muted",
  quiet: "text-fg-muted",
};

export function linkClasses(tone: LinkTone = "accent", className?: string): string {
  return cn(
    "hover:underline disabled:cursor-not-allowed disabled:text-fg-subtle disabled:no-underline",
    linkTones[tone],
    className,
  );
}
