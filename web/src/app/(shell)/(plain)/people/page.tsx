import { permanentRedirect } from "next/navigation";
import { byRole, directories } from "@/lib/directories";
import { directoryMetadata, renderDirectory } from "../PeopleDirectory";

type Props = { searchParams: Promise<{ role?: string | string[] }> };
export const generateMetadata = () => directoryMetadata(byRole.all);

export default async function PeoplePage({ searchParams }: Props) {
  const { role } = await searchParams;
  const target = directories.find((item) => item.role && item.role === role);
  if (target) permanentRedirect(target.href);
  return renderDirectory(byRole.all);
}
