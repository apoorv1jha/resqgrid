import { inventoryDetail, inventoryPatch } from "@/lib/inventory-api";
import { getResource } from "@/services/inventory-read";
import { updateResource } from "@/services/inventory-write";

export const GET = inventoryDetail(getResource);
export const PATCH = inventoryPatch(updateResource);
