import { inventoryList } from "@/lib/inventory-api";
import { allocationWriteRoute } from "@/lib/operations-api";
import { listAllocations } from "@/services/operations-read";
import { createAllocation } from "@/services/allocations";

export const GET = inventoryList(listAllocations);
export const POST = allocationWriteRoute(
  (actor, _id, key, input) => createAllocation(actor, key, input),
  201,
);
