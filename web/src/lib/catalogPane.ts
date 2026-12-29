import { createContext, useContext } from "react";

export const SongOpenContext = createContext(false);

export function useSongOpen(): boolean {
  return useContext(SongOpenContext);
}
