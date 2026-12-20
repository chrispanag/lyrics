import { byRole } from "@/lib/directories";
import { directoryMetadata, renderDirectory } from "../PeopleDirectory";

export const dynamic = "force-dynamic";
const directory = byRole.composer;
export const generateMetadata = () => directoryMetadata(directory);
export default function Page() {
  return renderDirectory(directory);
}
