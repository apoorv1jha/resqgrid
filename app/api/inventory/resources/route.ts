import { inventoryList, inventoryCreate } from "@/lib/inventory-api";
import { listResources } from "@/services/inventory-read";
import { createResource } from "@/services/inventory-write";

export const GET = inventoryList(listResources);
export const POST = inventoryCreate(createResource);
