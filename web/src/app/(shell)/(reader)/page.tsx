import { requestMessages } from "@/i18n/server";
import { CatalogHome } from "./readingPane";
export { generateMetadata } from "./catalogPage";

export default async function Page() {
  return <CatalogHome t={await requestMessages()} />;
}
