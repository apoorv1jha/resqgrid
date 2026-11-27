import { allocationWriteRoute } from "@/lib/operations-api";
import { cancelAllocation } from "@/services/allocations";

export const POST = allocationWriteRoute(cancelAllocation);
