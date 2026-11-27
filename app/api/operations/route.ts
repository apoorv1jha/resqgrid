import { inventoryList } from "@/lib/inventory-api";
import { operationalCreate } from "@/lib/operations-api";
import { listOperations } from "@/services/operations-read";
import { createOperation } from "@/services/operations";

export const GET = inventoryList(listOperations);
export const POST = operationalCreate("AUTHORITY", createOperation);
