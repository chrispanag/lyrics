"use client";
import { useMessages } from "@/i18n/client";
import { ChangePasswordPage } from "@/routes/AuthPages";
import { RequireAuth } from "@/routes/guards";

export default function Page() {
  const t = useMessages();

  return (
    <RequireAuth title={t.changePassword}>
      <ChangePasswordPage />
    </RequireAuth>
  );
}
