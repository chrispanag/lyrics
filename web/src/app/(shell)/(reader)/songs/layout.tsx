import { SongHistory } from "@/components/RelatedSongs";

// Keep the previous song across detail pages and forget it on leaving the reader.
export default function SongsLayout({ children }: { children: React.ReactNode }) {
  return <SongHistory>{children}</SongHistory>;
}
