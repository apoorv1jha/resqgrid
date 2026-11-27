import { scopedList } from "@/lib/operations-api";
import { listDispatchEvents } from "@/services/deliveries-read";

export const GET = scopedList(listDispatchEvents);
