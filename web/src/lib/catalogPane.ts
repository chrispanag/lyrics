import { createContext, useContext } from "react";

/** The slug we navigated directly from, if the last page was a song. */
export const PreviousSongSlug = createContext<string | null>(null);

/**
 * Whether a song is open beside the pane, which then names neither the tab nor
 * the page: the song does. Defaults to none, so a pane with no `ReaderSplit`
 * around it is a page of its own.
 */
export const SongOpenContext = createContext(false);

export function useSongOpen(): boolean {
  return useContext(SongOpenContext);
}
