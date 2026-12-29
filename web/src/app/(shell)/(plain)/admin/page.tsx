import { redirect } from "next/navigation";

import { ADMIN_TABS } from "@/routes/adminTabs";

export default function Page() {
  redirect(ADMIN_TABS[0].to);
}
