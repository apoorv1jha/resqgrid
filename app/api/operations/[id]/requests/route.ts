import { operationalWrite, scopedList } from "@/lib/operations-api";
import { listRequests } from "@/services/operations-read";
import { createResourceRequest } from "@/services/operations";

export const GET = scopedList(listRequests);
export const POST = operationalWrite("AUTHORITY", createResourceRequest, 201);
