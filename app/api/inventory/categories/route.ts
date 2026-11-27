import { inventoryList, inventoryCreate } from "@/lib/inventory-api";
import { listCategories } from "@/services/inventory-read";
import { createCategory } from "@/services/inventory-write";

export const GET = inventoryList(listCategories);
export const POST = inventoryCreate(createCategory);
