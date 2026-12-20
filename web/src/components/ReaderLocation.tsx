import { useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ListMusic } from "lucide-react";
import { keys } from "@/api/hooks";
import { useListPosition } from "@/api/useListPosition";
import { ListPlace } from "@/components/ListPlace";
import type { NavItem } from "@/components/navItems";
import { useCommon } from "@/i18n/common";
import type { Song } from "@/lib/types";

/**
 * Where the reader is, for the shrunk bar: the list and the place in it on a
 * song read from one ("Ρεμπέτικα · 3 of 20"), the song's title on any other,
 * the list's name on its page, and elsewhere `entry`, the tab the bar lights.
 * The song and the list are the page's own queries, so this asks for nothing
 * the page has not.
 */
export default function ReaderLocation({ entry }: { entry: NavItem | undefined }) {
  const t = useCommon();

  const { ref, list, position } = useListPosition();
  // Observe the page's read without creating a query. An observer mounted
  // before HydrationBoundary can otherwise race it with a second lyrics GET.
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
  // A list's own page.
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
  // Undefined only for a song read from a list, which returned above.
  return <span className="truncate">{entry && t[entry.label]}</span>;
}

function subscribeToNothing() {
  return () => {};
}
