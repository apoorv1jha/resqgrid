import { inventoryDetail, inventoryPatch } from "@/lib/inventory-api";
import { getLocation } from "@/services/inventory-read";
import { updateLocation } from "@/services/inventory-write";

export const GET = inventoryDetail(getLocation);
export const PATCH = inventoryPatch(updateLocation);
