import { inventoryList } from "@/lib/inventory-api";
import { listAuditLog } from "@/services/audit-read";

export const GET = inventoryList(listAuditLog);
