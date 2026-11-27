import { inventoryDetail } from "@/lib/inventory-api";
import { getDiscrepancy } from "@/services/deliveries-read";

export const GET = inventoryDetail(getDiscrepancy);
