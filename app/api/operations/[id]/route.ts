import { inventoryDetail } from "@/lib/inventory-api";
import { operationalWrite } from "@/lib/operations-api";
import { getOperation } from "@/services/operations-read";
import { updateOperation } from "@/services/operations";

export const GET = inventoryDetail(getOperation);
export const PATCH = operationalWrite("AUTHORITY", updateOperation);
