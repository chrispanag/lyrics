/*
 * A list's own address. The `@catalog` slot renders the list; this is the
 * reading pane beside it, with no song open, as beside the catalog.
 */
import { requestMessages } from "@/i18n/server";
import { EmptyReadingPane } from "../../readingPane";
export default async function Page() {
  return <EmptyReadingPane t={await requestMessages()} />;
}
export { generateMetadata } from "../../listPage";
