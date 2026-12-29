import { byRole } from "@/lib/directories";
import { directoryMetadata, renderDirectory, type DirectoryProps } from "../PeopleDirectory";

export const dynamic = "force-dynamic";
const directory = byRole.performer;
export const generateMetadata = (props?: DirectoryProps) => directoryMetadata(directory, props);
export default function Page(props?: DirectoryProps) {
  return renderDirectory(directory, props);
}
