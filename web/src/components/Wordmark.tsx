import { BrandIcon } from "@/components/brandIcon";

import { cn } from "@/lib/cn";
import { SITE_NAME } from "@/lib/site";

const markSizes = {
  md: "size-7",
  lg: "size-8",
};

export function BrandMark({ size = "md" }: { size?: keyof typeof markSizes }) {
  return <BrandIcon aria-hidden className={cn(markSizes[size], "text-accent")} />;
}

export function Wordmark({ size = "md" }: { size?: keyof typeof markSizes }) {
  return (
    <span className="inline-flex items-center gap-2">
      <BrandMark size={size} />
      <span className="text-xl font-semibold tracking-tight">{SITE_NAME}</span>
    </span>
  );
}
