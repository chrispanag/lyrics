import { releaseMetadata, ReleaseArchive, type ReleaseProps } from "../../ReleaseArchive";

export function generateMetadata(props: ReleaseProps) {
  return releaseMetadata("decades", props);
}

export default function Page(props: ReleaseProps) {
  return ReleaseArchive("decades", props);
}
