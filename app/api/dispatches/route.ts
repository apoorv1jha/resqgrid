import { inventoryList } from "@/lib/inventory-api";
import { newDispatchRoute } from "@/lib/delivery-api";
import { listDispatches } from "@/services/deliveries-read";
import { createDispatch } from "@/services/dispatches";

export const GET = inventoryList(listDispatches);
export const POST = newDispatchRoute(createDispatch);
