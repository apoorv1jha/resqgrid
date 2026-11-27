import { inventoryList } from "@/lib/inventory-api";
import { listDiscrepancies } from "@/services/deliveries-read";

export const GET = inventoryList(listDiscrepancies);
