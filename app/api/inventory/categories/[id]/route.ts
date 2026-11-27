import { inventoryPatch } from "@/lib/inventory-api";
import { updateCategory } from "@/services/inventory-write";

export const PATCH = inventoryPatch(updateCategory);
