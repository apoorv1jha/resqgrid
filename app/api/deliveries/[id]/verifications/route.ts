import { scopedList } from "@/lib/operations-api";
import { listVerifications } from "@/services/deliveries-read";

export const GET = scopedList(listVerifications);
