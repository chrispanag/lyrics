import NotFoundPage from "@/routes/NotFoundPage";
import { requestMessages } from "@/i18n/server";

export default async function NotFound() {
  return <NotFoundPage t={await requestMessages()} />;
}
