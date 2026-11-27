import "server-only";
import type {
  AllocationEventType,
  AllocationItem,
  AllocationStatus,
  Prisma,
} from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import type { z } from "zod";
import { AppError } from "@/lib/errors";
import { maxStoredQuantity } from "@/lib/inventory-quantity";
import { idempotencySchema, inventoryId } from "@/validators/inventory";
import {
  allocationCreate,
  allocationPatch,
  cancelSchema,
  releaseSchema,
} from "@/validators/operations";
import { utcToday } from "./inventory-read";
import {
  parseStockQuantity,
  recordStockMovement,
  stockBalance,
} from "./inventory-write";
import { audit, lockedWrite } from "./locked-write";
import {
  activeAllocations,
  ensureTeamAssignment,
  newCode,
  requestStatus,
  requireOpenOperation,
} from "./operations";
import type { Actor } from "./users";
import { activeReservation, allocationStatus } from "./dispatch-reservations";

type Tx = Prisma.TransactionClient;
type Result = { id: string; allocationCode: string; status: AllocationStatus };
type ItemStock = Pick<
  AllocationItem,
  | "resourceId"
  | "inventoryLocationId"
  | "inventoryBatchId"
  | "resourceRequestId"
>;

async function allocationWrite(
  actor: Actor,
  rawKey: unknown,
  command: object,
  work: (tx: Tx, requestHash: string) => Promise<Result>,
) {
  const idempotencyKey = idempotencySchema.parse(rawKey);
  const requestHash = createHash("sha256")
    .update(JSON.stringify(command))
    .digest("hex");
  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    const identity = { actorId: actor.id, idempotencyKey };
    const previous = await tx.allocationMutation.findUnique({
      where: { actorId_idempotencyKey: identity },
    });
    if (previous) {
      if (previous.requestHash !== requestHash) {
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This request key was already used for a different allocation change.",
        );
      }
      return { allocation: previous.result as Result, replayed: true };
    }
    const { id, allocationCode, status } = await work(tx, requestHash);
    const allocation = { id, allocationCode, status };
    await tx.allocationMutation.create({
      data: { ...identity, requestHash, result: allocation },
    });
    return { allocation, replayed: false };
  });
}

function event(
  tx: Tx,
  actor: Actor,
  allocationId: string,
  eventType: AllocationEventType,
  metadata: Prisma.InputJsonObject,
) {
  return tx.allocationEvent.create({
    data: { allocationId, actorId: actor.id, eventType, metadata },
  });
}

async function allocationEvent(
  tx: Tx,
  actor: Actor,
  id: string,
  eventType: AllocationEventType,
  metadata: Prisma.InputJsonObject,
) {
  await event(tx, actor, id, eventType, metadata);
  await audit(tx, actor, eventType, "Allocation", id, metadata);
}

async function findStock(
  tx: Tx,
  { resourceId, inventoryLocationId, inventoryBatchId }: ItemStock,
) {
  const stock = await tx.inventoryStock.findUnique({
    where: {
      resourceId_locationId_batchKey: {
        resourceId,
        locationId: inventoryLocationId,
        batchKey: inventoryBatchId ?? "-",
      },
    },
    include: { resource: true, location: true, batch: true },
  });
  if (!stock)
    throw new AppError(
      409,
      "STOCK_UNAVAILABLE",
      "No stock exists at the selected location and batch.",
    );
  return stock;
}

async function updateRequestBalance(
  tx: Tx,
  requestId: string,
  operationId: string,
  resourceId: string,
  delta: number,
) {
  const request = await tx.resourceRequest.findUniqueOrThrow({
    where: { id: requestId },
  });
  if (
    request.operationId !== operationId ||
    request.resourceId !== resourceId ||
    request.status === "CANCELLED"
  ) {
    throw new AppError(
      409,
      "REQUEST_INELIGIBLE",
      "The resource request must be active and match the operation and resource.",
    );
  }
  const fulfilledQty = request.fulfilledQty + delta;
  if (
    fulfilledQty < 0 ||
    fulfilledQty + (request.dispatchedQty ?? 0) > request.requestedQty
  ) {
    throw new AppError(
      409,
      "REQUEST_QUANTITY",
      "This change falls outside the request’s remaining requirement.",
    );
  }
  await tx.resourceRequest.update({
    where: { id: requestId },
    data: {
      fulfilledQty,
      status: requestStatus(
        request.requestedQty,
        fulfilledQty + (request.dispatchedQty ?? 0),
      ),
    },
  });
}

async function moveReservation(
  tx: Tx,
  actor: Actor,
  allocation: { id: string; operationId: string },
  item: ItemStock & { id: string },
  stock: Awaited<ReturnType<typeof findStock>>,
  delta: number,
  reason: string,
  requestHash: string,
) {
  const reserve = delta > 0;
  const expired = Boolean(
    stock.batch?.expiryDate && stock.batch.expiryDate < utcToday(),
  );
  if (
    reserve &&
    (!stock.resource.isActive ||
      !stock.location.isActive ||
      expired ||
      (stock.resource.requiresExpiryTracking && !stock.batch?.expiryDate))
  ) {
    throw new AppError(
      409,
      "STOCK_UNUSABLE",
      "Choose usable stock at an active location with valid batch tracking.",
    );
  }
  if (item.resourceRequestId) {
    await updateRequestBalance(
      tx,
      item.resourceRequestId,
      allocation.operationId,
      item.resourceId,
      delta,
    );
  }
  const before = stockBalance(stock);
  const after = {
    ...before,
    availableQty: before.availableQty - delta,
    reservedQty: before.reservedQty + delta,
  };
  const quantity = Math.abs(delta);
  const transaction = await recordStockMovement(
    tx,
    stock,
    {
      resourceId: item.resourceId,
      locationId: item.inventoryLocationId,
      batchId: item.inventoryBatchId,
      transactionType: reserve ? "RESERVE" : "RELEASE",
      sourceState: reserve ? "AVAILABLE" : "RESERVED",
      destinationState: reserve ? "RESERVED" : "AVAILABLE",
      quantity,
      unit: stock.resource.unit,
      beforeState: before,
      afterState: after,
      reason,
      referenceType: "ALLOCATION",
      referenceId: allocation.id,
      idempotencyKey: randomUUID(),
      requestHash,
      performedById: actor.id,
    },
    after,
  );
  await event(
    tx,
    actor,
    allocation.id,
    reserve ? "RESERVATION_CREATED" : "RESERVATION_RELEASED",
    {
      itemId: item.id,
      ledgerId: transaction.id,
      resourceId: item.resourceId,
      resourceName: stock.resource.name,
      resourceRequestId: item.resourceRequestId,
      quantity,
      unit: stock.resource.unit,
      reason,
    },
  );
}

export function createAllocation(actor: Actor, key: unknown, input: unknown) {
  const data = allocationCreate.parse(input);
  return allocationWrite(
    actor,
    key,
    { action: "create", data },
    async (tx, requestHash) => {
      const operation = await tx.rescueOperation.findUniqueOrThrow({
        where: { id: data.operationId },
        include: { area: { select: { id: true } } },
      });
      requireOpenOperation(operation.status, true);
      await ensureTeamAssignment(tx, actor, operation.id, data.rescueTeamId);
      const allocation = await tx.allocation.create({
        data: {
          allocationCode: newCode("ALLOC"),
          operationId: operation.id,
          rescueTeamId: data.rescueTeamId,
          allocatedById: actor.id,
          coordinationNotes: data.coordinationNotes,
        },
      });
      await allocationEvent(tx, actor, allocation.id, "ALLOCATION_CREATED", {
        operationId: operation.id,
        rescueTeamId: data.rescueTeamId,
        itemCount: data.items.length,
      });
      for (const line of data.items) {
        const target = {
          resourceId: line.resourceId,
          resourceRequestId: line.resourceRequestId ?? null,
          inventoryLocationId: line.inventoryLocationId,
          inventoryBatchId: line.inventoryBatchId ?? null,
        };
        const stock = await findStock(tx, target);
        const quantity = parseStockQuantity(line.quantity, stock.resource.unit);
        const item = await tx.allocationItem.create({
          data: { ...target, allocationId: allocation.id, quantity },
        });
        await moveReservation(
          tx,
          actor,
          allocation,
          item,
          stock,
          quantity,
          "Initial allocation reservation",
          requestHash,
        );
      }
      if (data.coordinationNotes)
        await allocationEvent(
          tx,
          actor,
          allocation.id,
          "COORDINATION_NOTE_ADDED",
          { notes: data.coordinationNotes },
        );
      return allocation;
    },
  );
}

async function editableAllocation(tx: Tx, id: string) {
  const allocation = await tx.allocation.findUniqueOrThrow({
    where: { id },
    include: {
      operation: { select: { status: true } },
      items: { include: { resource: { select: { unit: true } } } },
    },
  });
  requireOpenOperation(allocation.operation.status);
  // Future dispatch states must explicitly opt in to stock changes.
  if (
    allocation.status !== activeAllocations[0] &&
    allocation.status !== activeAllocations[1]
  ) {
    throw new AppError(
      409,
      "ALLOCATION_INELIGIBLE",
      "This allocation has no eligible reservations to change.",
    );
  }
  if (
    await tx.dispatch.findFirst({
      where: { allocationId: id, status: "PREPARING" },
      select: { id: true },
    })
  ) {
    throw new AppError(
      409,
      "DISPATCH_PREPARING",
      "Finish or cancel prepared dispatches before changing this allocation.",
    );
  }
  return allocation;
}

type Editable = Awaited<ReturnType<typeof editableAllocation>>;
type Change = { item: Editable["items"][number]; delta: number };
type AllocationChange =
  | { type: "modify"; data: z.infer<typeof allocationPatch> }
  | { type: "release"; data: z.infer<typeof releaseSchema> }
  | { type: "cancel"; data: z.infer<typeof cancelSchema> };

function getChanges(allocation: Editable, command: AllocationChange): Change[] {
  if (command.type === "cancel") {
    return allocation.items
      .map((item) => ({ item, delta: -activeReservation(item) }))
      .filter((change) => change.delta !== 0);
  }
  return (command.data.items ?? [])
    .map((change) => {
      const item = allocation.items.find((row) => row.id === change.itemId);
      if (!item)
        throw new AppError(404, "ITEM_NOT_FOUND", "Allocation item not found.");
      const active = activeReservation(item);
      const amount = parseStockQuantity(
        change.quantity,
        item.resource.unit,
        command.type === "modify",
      );
      if (command.type === "release" && amount > active) {
        throw new AppError(
          409,
          "RELEASE_QUANTITY",
          "You can only release the item’s active reservation.",
        );
      }
      return {
        item,
        delta: command.type === "modify" ? amount - active : -amount,
      };
    })
    .filter((change) => change.delta !== 0);
}

async function changeAllocation(
  actor: Actor,
  rawId: string,
  key: unknown,
  command: AllocationChange,
) {
  const id = inventoryId.parse(rawId);
  return allocationWrite(
    actor,
    key,
    { id, ...command },
    async (tx, requestHash) => {
      const allocation = await editableAllocation(tx, id);
      if (
        command.type === "cancel" &&
        allocation.items.some((item) => (item.dispatchedQty ?? 0) > 0)
      ) {
        throw new AppError(
          409,
          "ALLOCATION_DISPATCHED",
          "Release the remaining reservation individually after recorded handover.",
        );
      }
      const changes = getChanges(allocation, command);
      if (changes.some((change) => change.delta > 0)) {
        requireOpenOperation(allocation.operation.status, true);
        await ensureTeamAssignment(
          tx,
          actor,
          allocation.operationId,
          allocation.rescueTeamId,
        );
      }
      // Apply releases first so moving reservations between existing lines can
      // reuse capacity from the same request or stock balance in one mutation.
      for (const { item, delta } of changes.sort((a, b) => a.delta - b.delta)) {
        const stock = await findStock(tx, item);
        const quantity = item.quantity + Math.max(delta, 0);
        const releasedQty = item.releasedQty + Math.max(-delta, 0);
        if (
          quantity > maxStoredQuantity ||
          releasedQty + (item.dispatchedQty ?? 0) > quantity
        ) {
          throw new AppError(
            409,
            "ITEM_QUANTITY_LIMIT",
            "This change exceeds the supported item balance.",
          );
        }
        await moveReservation(
          tx,
          actor,
          allocation,
          item,
          stock,
          delta,
          command.data.reason ?? "Allocation quantity change",
          requestHash,
        );
        await tx.allocationItem.update({
          where: { id: item.id },
          data: { quantity, releasedQty },
        });
        item.quantity = quantity;
        item.releasedQty = releasedQty;
      }
      const status =
        command.type === "cancel"
          ? "CANCELLED"
          : allocationStatus(allocation.items);
      const coordinationNotes =
        command.type === "modify" ? command.data.coordinationNotes : undefined;
      const updated = await tx.allocation.update({
        where: { id },
        data: { status, coordinationNotes },
      });
      if (
        coordinationNotes !== undefined &&
        coordinationNotes !== allocation.coordinationNotes
      ) {
        await allocationEvent(tx, actor, id, "COORDINATION_NOTE_ADDED", {
          notes: coordinationNotes,
        });
      }
      if (changes.length > 0 || command.type === "cancel") {
        await allocationEvent(
          tx,
          actor,
          id,
          command.type === "cancel"
            ? "ALLOCATION_CANCELLED"
            : "ALLOCATION_MODIFIED",
          {
            reason: command.data.reason ?? null,
            status,
            changes: changes.map(({ item, delta }) => ({
              itemId: item.id,
              resourceId: item.resourceId,
              delta,
              unit: item.resource.unit,
            })),
          },
        );
      }
      return updated;
    },
  );
}

export function modifyAllocation(
  actor: Actor,
  id: string,
  key: unknown,
  input: unknown,
) {
  return changeAllocation(actor, id, key, {
    type: "modify",
    data: allocationPatch.parse(input),
  });
}

export function releaseAllocation(
  actor: Actor,
  id: string,
  key: unknown,
  input: unknown,
) {
  return changeAllocation(actor, id, key, {
    type: "release",
    data: releaseSchema.parse(input),
  });
}

export function cancelAllocation(
  actor: Actor,
  id: string,
  key: unknown,
  input: unknown,
) {
  return changeAllocation(actor, id, key, {
    type: "cancel",
    data: cancelSchema.parse(input),
  });
}
