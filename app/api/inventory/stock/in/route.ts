import { inventoryStockPost } from "@/lib/inventory-api";
import { receiveStock } from "@/services/inventory-write";

export const POST = inventoryStockPost(receiveStock);
