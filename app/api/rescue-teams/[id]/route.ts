import { inventoryDetail } from "@/lib/inventory-api";
import { operationalWrite } from "@/lib/operations-api";
import { getTeam } from "@/services/operations-read";
import { updateTeam } from "@/services/operations";

export const GET = inventoryDetail(getTeam);
export const PATCH = operationalWrite("ADMIN", updateTeam);
