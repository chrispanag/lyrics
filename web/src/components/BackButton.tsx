import { useCommon } from "@/i18n/common";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "@/lib/navigation";

import { useAuth } from "@/auth/useAuth";
import { cn } from "@/lib/cn";
import { upHref } from "@/lib/listContext";

export function BackButton({
  className,
  children,
  label,
}: {
  className?: string | undefined;
  children?: ReactNode;
  label?: string | undefined;
}) {
  const t = useCommon();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => router.back(upHref(pathname, searchParams, { signedIn: Boolean(user) }))}
      className={cn(
        "-ml-2 flex min-w-0 items-center gap-1 rounded-compact p-2 text-sm text-fg-tertiary hover:bg-subtle",
        className,
      )}
    >
      <ArrowLeft aria-hidden className="browse-arrow size-4 shrink-0" />
      {children ?? t.back}
    </button>
  );
}
