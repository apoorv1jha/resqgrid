import { scopedList } from "@/lib/operations-api";
import { listAllocationEvents } from "@/services/operations-read";

export const GET = scopedList(listAllocationEvents);
