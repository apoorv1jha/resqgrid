import { deliveryActionRoute } from "@/lib/delivery-api";
import { reviewDeliveryIssue } from "@/services/discrepancies";

export const POST = deliveryActionRoute("AUTHORITY", (actor, id, key, input) =>
  reviewDeliveryIssue(actor, id, key, input, "reverify"),
);
