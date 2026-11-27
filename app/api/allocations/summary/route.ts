import { operationalSummary } from "@/lib/operations-api";
import { allocationSummary } from "@/services/operations-read";

export const GET = operationalSummary(allocationSummary);
