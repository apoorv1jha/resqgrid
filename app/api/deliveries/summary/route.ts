import { operationalSummary } from "@/lib/operations-api";
import { deliverySummary } from "@/services/deliveries-read";

export const GET = operationalSummary(deliverySummary);
