"use client";
import { useMessages } from "@/i18n/client";
import { ListsPage } from "@/routes/ListsPages";
import { RequireAuth } from "@/routes/guards";

export default function Page() {
  const t = useMessages();

  return (
    <RequireAuth title={t.yourLists}>
      <ListsPage />
    </RequireAuth>
  );
}
