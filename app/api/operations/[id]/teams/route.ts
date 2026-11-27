import { operationalWrite } from "@/lib/operations-api";
import { changeTeamAssignment } from "@/services/operations";

export const POST = operationalWrite("AUTHORITY", changeTeamAssignment);
