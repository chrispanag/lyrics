import { useCommon } from "./common";
import { listsEl } from "./lists.el";
import { listsEn } from "./lists.en";

// Keep the rest of the signed-in interface out of public list pages.
export function useListMessages() {
  const { locale, myNotes, songCount } = useCommon();
  return { myNotes, songCount, ...(locale === "el" ? listsEl : listsEn) };
}
