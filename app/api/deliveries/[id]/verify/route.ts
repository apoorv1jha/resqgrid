import { deliveryActionRoute } from "@/lib/delivery-api";
import { verifyDelivery } from "@/services/delivery-verification";

export const POST = deliveryActionRoute("GROUND_OFFICER", verifyDelivery, 201);
