import { catalogPageHref } from "@/lib/browse";
import { permanentRedirect } from "next/navigation";
import { byRole, directories } from "@/lib/directories";
import {
  directoryMetadata,
  pageNumber,
  renderDirectory,
  type DirectoryProps,
} from "../PeopleDirectory";

export const generateMetadata = (props?: DirectoryProps) => directoryMetadata(byRole.all, props);

export default async function PeoplePage({ searchParams }: DirectoryProps) {
  const { role } = await searchParams;
  const target = directories.find((item) => item.role && item.role === role);
  if (target) permanentRedirect(catalogPageHref(target.href, await pageNumber({ searchParams })));
  return renderDirectory(byRole.all, { searchParams });
}
