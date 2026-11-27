import { deliveryActionRoute } from "@/lib/delivery-api";
import { cancelDispatch } from "@/services/dispatches";

export const POST = deliveryActionRoute("AUTHORITY", cancelDispatch);
