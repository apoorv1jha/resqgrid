import { operationalWrite } from "@/lib/operations-api";
import { updateResourceRequest } from "@/services/operations";

export const PATCH = operationalWrite("AUTHORITY", updateResourceRequest);
