import { BackButton } from "@/components/BackButton";
import { useCommon } from "@/i18n/common";
import type { ListPosition } from "@/lib/listContext";

export function ListPlace({ position }: { position: ListPosition }) {
  const t = useCommon();
  return (
    <>
      <span className="min-w-0 truncate text-fg-secondary">{position.listName}</span>
      <span className="shrink-0 text-fg-tertiary">·</span>
      <span className="shrink-0 tabular-nums text-fg-tertiary">
        {t.position(position.index + 1, position.total)}
      </span>
    </>
  );
}

export function BackToList({
  position,
  className,
}: {
  position: ListPosition;
  className?: string;
}) {
  const t = useCommon();
  return (
    <BackButton
      className={className}
      label={t.backToList(position.listName, t.position(position.index + 1, position.total))}
    >
      <ListPlace position={position} />
    </BackButton>
  );
}
