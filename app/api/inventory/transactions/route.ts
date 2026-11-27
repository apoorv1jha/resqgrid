import { inventoryList } from "@/lib/inventory-api";
import { listTransactions } from "@/services/inventory-read";

export const GET = inventoryList(listTransactions);
