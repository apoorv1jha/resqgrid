import { inventoryStockPost } from "@/lib/inventory-api";
import { adjustStock } from "@/services/inventory-write";

export const POST = inventoryStockPost(adjustStock);
