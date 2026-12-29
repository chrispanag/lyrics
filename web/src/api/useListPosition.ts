import { useCommon } from "@/i18n/common";
import { usePersonalNotes } from "@/api/personalNotes";
import { useList } from "@/api/hooks";
import { useAuth } from "@/auth/useAuth";
import { NOTES_LIST_ID, listInView, listPosition, songRefFromPath } from "@/lib/listContext";
import { usePathname, useSearchParams } from "@/lib/navigation";

export function useListPosition() {
  const t = useCommon();
  const { loading } = useAuth();
  const pathname = usePathname();
  const params = useSearchParams();
  const ref = songRefFromPath(pathname) ?? undefined;
  const id = listInView(pathname, params);
  const { notes } = usePersonalNotes();
  const { data: ordinary } = useList(
    id === NOTES_LIST_ID ? undefined : (id ?? undefined),
    !loading,
  );
  const list = id === NOTES_LIST_ID ? { id, name: t.myNotes, songs: notes } : ordinary;
  const position = list && ref ? listPosition(list, ref) : null;
  return { ref, list, position };
}
