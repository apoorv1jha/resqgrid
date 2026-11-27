export const dynamic = "force-dynamic";
import { dashboardUser } from "@/lib/permissions";
import { Shell } from "@/components/layout/shell";
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await dashboardUser();
  return <Shell user={user}>{children}</Shell>;
}
