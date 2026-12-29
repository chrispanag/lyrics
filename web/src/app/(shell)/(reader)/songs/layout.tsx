import { SongHistory } from "@/components/RelatedSongs";

export default function SongsLayout({ children }: { children: React.ReactNode }) {
  return <SongHistory>{children}</SongHistory>;
}
