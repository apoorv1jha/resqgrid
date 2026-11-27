import { inventoryDetail } from "@/lib/inventory-api";
import { getDispatch } from "@/services/deliveries-read";

export const GET = inventoryDetail(getDispatch);
