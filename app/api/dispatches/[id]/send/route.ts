import { deliveryActionRoute } from "@/lib/delivery-api";
import { sendDispatch } from "@/services/dispatches";

export const POST = deliveryActionRoute("AUTHORITY", sendDispatch);
