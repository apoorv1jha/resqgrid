import { NewAllocationPage } from "@/features/operations/pages";
import type { SearchParams } from "@/features/inventory/tables";

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <NewAllocationPage searchParams={searchParams} />;
}
