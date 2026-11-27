import { inventoryList } from "@/lib/inventory-api";
import { listDispatches } from "@/services/deliveries-read";

export const GET = inventoryList((actor, query) =>
  listDispatches(actor, query, true),
);
