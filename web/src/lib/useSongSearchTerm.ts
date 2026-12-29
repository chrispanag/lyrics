import { type QueryKey, useQueryClient } from "@tanstack/react-query";

import { useDebounced } from "./useDebounced";

export function useSongSearchTerm(draft: string, key: QueryKey) {
  const client = useQueryClient();
  const length = draft.trim().length;
  const settled = useDebounced(draft, length <= 2 ? 250 : length <= 4 ? 150 : 115);
  if (!draft || settled === draft) return draft;
  const cached = client.getQueryState(key);
  return cached?.status === "success" && !cached.isInvalidated ? draft : settled;
}
