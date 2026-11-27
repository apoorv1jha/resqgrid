import { DispatchDetails } from "@/features/deliveries/pages";
import type { SearchParams } from "@/features/inventory/tables";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  return (
    <DispatchDetails
      role="GROUND_OFFICER"
      id={(await params).id}
      searchParams={searchParams}
    />
  );
}
