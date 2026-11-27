import { inventoryDetail } from "@/lib/inventory-api";
import { getTransaction } from "@/services/inventory-read";

export const GET = inventoryDetail(getTransaction);
