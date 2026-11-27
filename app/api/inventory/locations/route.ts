import { inventoryList, inventoryCreate } from "@/lib/inventory-api";
import { listLocations } from "@/services/inventory-read";
import { createLocation } from "@/services/inventory-write";

export const GET = inventoryList(listLocations);
export const POST = inventoryCreate(createLocation);
