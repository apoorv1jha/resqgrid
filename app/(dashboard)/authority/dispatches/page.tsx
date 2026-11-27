import { DispatchListPage } from "@/features/deliveries/pages";
import type { SearchParams } from "@/features/inventory/tables";

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <DispatchListPage role="AUTHORITY" searchParams={searchParams} />;
}
