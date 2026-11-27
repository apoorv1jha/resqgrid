import { inventoryStockPost } from "@/lib/inventory-api";
import { maintainStock } from "@/services/inventory-write";

export const POST = inventoryStockPost(maintainStock);
