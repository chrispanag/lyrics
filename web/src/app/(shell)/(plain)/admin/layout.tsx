import { AdminConsole } from "@/routes/AdminPages";
import { RequireAdmin } from "@/routes/guards";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAdmin>
      <AdminConsole>{children}</AdminConsole>
    </RequireAdmin>
  );
}
