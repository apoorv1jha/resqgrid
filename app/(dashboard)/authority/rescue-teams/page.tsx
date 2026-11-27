import { TeamsPage } from "@/features/operations/pages";
import type { SearchParams } from "@/features/inventory/tables";

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <TeamsPage role="AUTHORITY" searchParams={searchParams} />;
}
