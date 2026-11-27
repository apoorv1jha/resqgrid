import { AllocationsPage } from "@/features/operations/pages";
import type { SearchParams } from "@/features/inventory/tables";

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <AllocationsPage role="GROUND_OFFICER" searchParams={searchParams} />;
}
