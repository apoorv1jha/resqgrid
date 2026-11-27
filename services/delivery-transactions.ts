import "server-only";
import type {
  DispatchEventType,
  DispatchStatus,
  InventoryTransactionType,
  Prisma,
  Role,
} from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import { idempotencySchema } from "@/validators/inventory";
import { recordStockMovement, stockBalance } from "./inventory-write";
import { audit, lockedWrite } from "./locked-write";
import type { Actor } from "./users";

export type Tx = Prisma.TransactionClient;
export const awaitingReceipt = [
  "IN_TRANSIT",
  "PARTIALLY_VERIFIED",
  "DISCREPANCY_REPORTED",
] as const;
export const unfinishedDispatches = ["PREPARING", ...awaitingReceipt] as const;
type Result = { id: string; status: string; dispatchId?: string };
const fields = {
  RESERVED: "reservedQty",
  IN_TRANSIT: "inTransitQty",
  DELIVERED: "deliveredQty",
  UNRESOLVED_SHORTAGE: "unresolvedQty",
  QUARANTINED: "quarantinedQty",
} as const;
type Bucket = keyof typeof fields;
type StockIdentity = {
  resourceId: string;
  inventoryLocationId: string;
  inventoryBatchId: string | null;
};

export function canVerify(status: DispatchStatus) {
  return (awaitingReceipt as readonly DispatchStatus[]).includes(status);
}

export async function assertDestination(
  tx: Tx,
  actor: Actor,
  destinationAreaId: string,
) {
  if (
    actor.role === "GROUND_OFFICER" &&
    !(await tx.fieldAssignment.findUnique({
      where: {
        officerId_areaId: { officerId: actor.id, areaId: destinationAreaId },
      },
      select: { id: true },
    }))
  ) {
    throw new AppError(
      404,
      "NOT_FOUND",
      "Dispatch not found in your assigned areas.",
    );
  }
}

export async function deliveryWrite(
  actor: Actor,
  role: Role,
  rawKey: unknown,
  command: object,
  work: (tx: Tx, hash: string) => Promise<Result>,
) {
  const idempotencyKey = idempotencySchema.parse(rawKey);
  const requestHash = createHash("sha256")
    .update(JSON.stringify(command))
    .digest("hex");
  return lockedWrite(actor, role, async (tx) => {
    const key = { actorId: actor.id, idempotencyKey };
    const existing = await tx.dispatchMutation.findUnique({
      where: { actorId_idempotencyKey: key },
    });
    if (existing) {
      if (existing.requestHash !== requestHash)
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This key has already been used for a different delivery action.",
        );
      const data = existing.result as Result;
      if (actor.role === "GROUND_OFFICER" && data.dispatchId) {
        const dispatch = await tx.dispatch.findUniqueOrThrow({
          where: { id: data.dispatchId },
          select: { destinationAreaId: true },
        });
        await assertDestination(tx, actor, dispatch.destinationAreaId);
      }
      return { data, replayed: true };
    }
    const data = await work(tx, requestHash);
    await tx.dispatchMutation.create({
      data: { ...key, requestHash, result: data },
    });
    return { data, replayed: false };
  });
}

export async function dispatchEvent(
  tx: Tx,
  actor: Actor,
  dispatchId: string,
  eventType: DispatchEventType,
  metadata: Prisma.InputJsonObject,
) {
  await tx.dispatchEvent.create({
    data: { dispatchId, actorId: actor.id, eventType, metadata },
  });
  await audit(tx, actor, eventType, "Dispatch", dispatchId, metadata);
}

export function dispatchStock(tx: Tx, line: StockIdentity) {
  return tx.inventoryStock.findUniqueOrThrow({
    where: {
      resourceId_locationId_batchKey: {
        resourceId: line.resourceId,
        locationId: line.inventoryLocationId,
        batchKey: line.inventoryBatchId ?? "-",
      },
    },
    include: { resource: true, location: true, batch: true },
  });
}

export async function transferDeliveryStock(
  tx: Tx,
  actor: Actor,
  dispatchId: string,
  line: StockIdentity,
  quantity: number,
  from: Bucket,
  to: Bucket,
  transactionType: InventoryTransactionType,
  reason: string,
  requestHash: string,
) {
  if (quantity === 0) return;
  const stock = await dispatchStock(tx, line);
  const before = stockBalance(stock);
  const after = { ...before };
  after[fields[from]] -= quantity;
  after[fields[to]] += quantity;
  const sum = (state: typeof before) =>
    Object.values(state).reduce((total, qty) => total + qty, 0);
  if (quantity < 0 || sum(before) !== sum(after))
    throw new AppError(
      409,
      "UNBALANCED_MOVEMENT",
      "The movement does not conserve stock.",
    );
  return recordStockMovement(
    tx,
    stock,
    {
      resourceId: stock.resourceId,
      locationId: stock.locationId,
      batchId: stock.batchId,
      quantity,
      unit: stock.resource.unit,
      transactionType,
      beforeState: before,
      afterState: after,
      sourceState: from,
      destinationState: to,
      reason,
      referenceType: "DISPATCH",
      referenceId: dispatchId,
      idempotencyKey: randomUUID(),
      requestHash,
      performedById: actor.id,
    },
    after,
  );
}

export async function refreshedReceiptStatus(
  tx: Tx,
  dispatchId: string,
): Promise<DispatchStatus> {
  const items = await tx.dispatchItem.findMany({
    where: { dispatchId },
    select: { expectedQty: true, verifiedReceivedQty: true },
  });
  const open = await tx.deliveryDiscrepancy.count({
    where: { dispatchId, status: { not: "RESOLVED" } },
  });
  const nonShortages = await tx.deliveryDiscrepancy.count({
    where: {
      dispatchId,
      status: { not: "RESOLVED" },
      discrepancyType: { not: "SHORTAGE" },
    },
  });
  const outstanding = items.some(
    (line) => line.verifiedReceivedQty < line.expectedQty,
  );
  if (nonShortages || (!outstanding && open)) return "DISCREPANCY_REPORTED";
  if (!outstanding) return "VERIFIED";
  return items.some((line) => line.verifiedReceivedQty > 0)
    ? "PARTIALLY_VERIFIED"
    : open
      ? "DISCREPANCY_REPORTED"
      : "IN_TRANSIT";
}
