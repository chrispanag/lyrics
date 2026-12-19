import { type QueryKey, useQueryClient } from "@tanstack/react-query";

import { useDebounced } from "./useDebounced";

// Short prefixes match much of the catalog. Give the reader time to finish
// typing them, then shorten the wait as the search becomes more specific.
export function useSongSearchTerm(draft: string, key: QueryKey) {
  const client = useQueryClient();
  const length = draft.trim().length;
  const settled = useDebounced(draft, length <= 2 ? 250 : length <= 4 ? 150 : 115);
  if (!draft || settled === draft) return draft;
  // Look up only the exact view. React Query still controls revalidation.
  const cached = client.getQueryState(key);
  return cached?.status === "success" && !cached.isInvalidated ? draft : settled;
}
