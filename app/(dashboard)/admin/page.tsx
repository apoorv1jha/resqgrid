import { AdminDashboard } from "@/components/dashboard/admin";
export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AdminDashboard params={await searchParams} />;
}
