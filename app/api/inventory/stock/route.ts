import { inventoryList } from "@/lib/inventory-api";
import { listStock } from "@/services/inventory-read";

export const GET = inventoryList(listStock);
