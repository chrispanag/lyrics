import { requestMessages } from "@/i18n/server";
import { EmptyReadingPane } from "../../readingPane";
export default async function Page() {
  return <EmptyReadingPane t={await requestMessages()} />;
}
export { generateMetadata } from "../../listPage";
