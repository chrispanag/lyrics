import { byRole } from "@/lib/directories";
import { directoryMetadata, renderDirectory } from "../PeopleDirectory";

export const dynamic = "force-dynamic";
const directory = byRole.performer;
export const generateMetadata = () => directoryMetadata(directory);
export default function Page() {
  return renderDirectory(directory);
}
