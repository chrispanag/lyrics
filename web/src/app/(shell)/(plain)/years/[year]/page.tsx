import { ArchivePage } from "../../ArchivePage";
import { archiveMetadata, type ArchiveProps } from "../../releaseArchive";

export function generateMetadata(props: ArchiveProps) {
  return archiveMetadata("year", props);
}

export default function Page(props: ArchiveProps) {
  return <ArchivePage kind="year" {...props} />;
}
