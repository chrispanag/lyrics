import { SongsPane } from "@/routes/SongsPane";

// On a direct song link ReaderSplit mounts the slot only when visible.
// SongsPane loads just the pane named in the URL after the document loads.
export default function SongsBesideSong() {
  return <SongsPane />;
}
