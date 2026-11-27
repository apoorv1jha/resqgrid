import { allocationWriteRoute } from "@/lib/operations-api";
import { releaseAllocation } from "@/services/allocations";

export const POST = allocationWriteRoute(releaseAllocation);
