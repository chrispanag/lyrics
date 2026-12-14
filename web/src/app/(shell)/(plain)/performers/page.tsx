import { byRole } from "@/lib/directories";
import { directoryMetadata, renderDirectory } from "../PeopleDirectory";

export const dynamic = "force-dynamic";
const directory = byRole.performer;
export const metadata = directoryMetadata(directory);
export default function Page() {
  return renderDirectory(directory);
}
