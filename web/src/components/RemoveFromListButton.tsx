import { useMessages } from "@/i18n/client";
import { LoaderCircle, X } from "lucide-react";

import { rowControlChrome } from "./buttonStyles";
import { cn } from "@/lib/cn";

export function RemoveFromListButton({
  title,
  pending,
  onRemove,
}: {
  title: string;
  pending: boolean;
  onRemove: () => void;
}) {
  const t = useMessages();

  return (
    <button
      type="button"
      onClick={onRemove}
      disabled={pending}
      aria-label={t.removeFromList(title)}
      className={cn(
        rowControlChrome,
        "hover:bg-danger-subtle hover:text-fg-danger focus-visible:ring-danger disabled:cursor-not-allowed disabled:opacity-50",
      )}
    >
      {pending ? (
        <LoaderCircle aria-hidden className="size-5 animate-spin" />
      ) : (
        <X aria-hidden className="size-5" />
      )}
    </button>
  );
}
