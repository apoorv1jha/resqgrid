import { AllocationDetails } from "@/features/operations/pages";
import type { SearchParams } from "@/features/inventory/tables";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  return (
    <AllocationDetails
      role="GROUND_OFFICER"
      id={(await params).id}
      searchParams={searchParams}
    />
  );
}
