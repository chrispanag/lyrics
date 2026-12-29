import { useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ListMusic } from "lucide-react";
import { keys } from "@/api/hooks";
import { useListPosition } from "@/api/useListPosition";
import { ListPlace } from "@/components/ListPlace";
import type { NavItem } from "@/components/navItems";
import { useCommon } from "@/i18n/common";
import type { Song } from "@/lib/types";

export default function ReaderLocation({ entry }: { entry: NavItem | undefined }) {
  const t = useCommon();

  const { ref, list, position } = useListPosition();
  const client = useQueryClient();
  const song = useSyncExternalStore(
    ref ? client.getQueryCache().subscribe : subscribeToNothing,
    () => (ref ? client.getQueryData<Song>(keys.song(ref)) : undefined),
    () => undefined,
  );
  if (position) {
    return (
      <>
        <ListMusic aria-hidden className="size-3.5 shrink-0" />
        <ListPlace position={position} />
      </>
    );
  }
  if (list && !ref) {
    return (
      <>
        <ListMusic aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{list.name}</span>
      </>
    );
  }
  if (ref) {
    return song ? (
      <span className="truncate" lang={song.language}>
        {song.title}
      </span>
    ) : (
      <span className="truncate">{t.song}</span>
    );
  }
  return <span className="truncate">{entry && t[entry.label]}</span>;
}

function subscribeToNothing() {
  return () => {};
}
