import { inventoryList } from "@/lib/inventory-api";
import { deliveryNotifications } from "@/services/deliveries-read";

export const GET = inventoryList(deliveryNotifications);
