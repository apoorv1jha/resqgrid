import { inventoryList } from "@/lib/inventory-api";
import { operationalCreate } from "@/lib/operations-api";
import { listTeams } from "@/services/operations-read";
import { createTeam } from "@/services/operations";

export const GET = inventoryList(listTeams);
export const POST = operationalCreate("ADMIN", createTeam);
