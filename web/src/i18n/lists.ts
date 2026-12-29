import { useCommon } from "./common";
import { listsEl } from "./lists.el";
import { listsEn } from "./lists.en";

export function useListMessages() {
  const { locale, myNotes, songCount } = useCommon();
  return { myNotes, songCount, ...(locale === "el" ? listsEl : listsEn) };
}
