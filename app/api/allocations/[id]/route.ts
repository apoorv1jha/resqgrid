import { inventoryDetail } from "@/lib/inventory-api";
import { allocationWriteRoute } from "@/lib/operations-api";
import { getAllocation } from "@/services/operations-read";
import { modifyAllocation } from "@/services/allocations";

export const GET = inventoryDetail(getAllocation);
export const PATCH = allocationWriteRoute(modifyAllocation);
