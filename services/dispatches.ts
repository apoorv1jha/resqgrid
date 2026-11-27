import "server-only";
import type { AllocationItem } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { utcToday } from "./inventory-read";
import { parseStockQuantity } from "./inventory-write";
import { inventoryId } from "@/validators/inventory";
import {
  dispatchCancel,
  dispatchCreate,
  dispatchSend,
} from "@/validators/deliveries";
import { activeAllocations, newCode, requireOpenOperation } from "./operations";
import {
  deliveryWrite,
  dispatchEvent,
  dispatchStock,
  transferDeliveryStock,
  type Tx,
} from "./delivery-transactions";
import type { Actor } from "./users";
import {
  activeReservation,
  allocationStatus,
  preparedByItem,
} from "./dispatch-reservations";

async function checkStock(tx: Tx, item: AllocationItem) {
  const stock = await dispatchStock(tx, item);
  if (
    !stock.resource.isActive ||
    !stock.location.isActive ||
    (stock.batch?.expiryDate && stock.batch.expiryDate < utcToday())
  ) {
    throw new AppError(
      409,
      "STOCK_UNUSABLE",
      "The stock reserved for this line is no longer eligible for handover.",
    );
  }
  return stock;
}

export function createDispatch(actor: Actor, key: unknown, input: unknown) {
  const data = dispatchCreate.parse(input);
  return deliveryWrite(
    actor,
    "AUTHORITY",
    key,
    { action: "prepare", data },
    async (tx) => {
      const allocation = await tx.allocation.findUniqueOrThrow({
        where: { id: data.allocationId },
        include: { operation: true, rescueTeam: true, items: true },
      });
      requireOpenOperation(allocation.operation.status, true);
      if (
        !activeAllocations.some((state) => state === allocation.status) ||
        !allocation.rescueTeam.isActive ||
        (data.rescueTeamId && data.rescueTeamId !== allocation.rescueTeamId)
      ) {
        throw new AppError(
          409,
          "ALLOCATION_INELIGIBLE",
          "Choose an eligible allocation and its assigned team.",
        );
      }
      await tx.area.findUniqueOrThrow({
        where: { id: data.destinationAreaId },
      });
      const reserved = await preparedByItem(
        tx,
        data.items.map((item) => item.allocationItemId),
      );
      const dispatch = await tx.dispatch.create({
        data: {
          dispatchCode: newCode("DSP"),
          allocationId: allocation.id,
          operationId: allocation.operationId,
          rescueTeamId: allocation.rescueTeamId,
          destinationAreaId: data.destinationAreaId,
          createdById: actor.id,
          coordinationNotes: data.coordinationNotes,
        },
      });
      for (const line of data.items) {
        const item = allocation.items.find(
          (row) => row.id === line.allocationItemId,
        );
        if (!item)
          throw new AppError(
            404,
            "ITEM_NOT_FOUND",
            "Allocation item not found.",
          );
        const stock = await checkStock(tx, item);
        const quantity = parseStockQuantity(line.quantity, stock.resource.unit);
        if (quantity > activeReservation(item) - (reserved.get(item.id) ?? 0)) {
          throw new AppError(
            409,
            "RESERVATION_QUANTITY",
            "The quantity exceeds this line’s dispatchable reservation.",
          );
        }
        await tx.dispatchItem.create({
          data: {
            dispatchId: dispatch.id,
            allocationItemId: item.id,
            resourceId: item.resourceId,
            inventoryLocationId: item.inventoryLocationId,
            inventoryBatchId: item.inventoryBatchId,
            expectedQty: quantity,
          },
        });
      }
      await dispatchEvent(tx, actor, dispatch.id, "DISPATCH_CREATED", {
        allocationId: allocation.id,
        destinationAreaId: data.destinationAreaId,
        itemCount: data.items.length,
      });
      return dispatch;
    },
  );
}

export function sendDispatch(
  actor: Actor,
  rawId: string,
  key: unknown,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const data = dispatchSend.parse(input);
  return deliveryWrite(
    actor,
    "AUTHORITY",
    key,
    { action: "send", id, data },
    async (tx, hash) => {
      const dispatch = await tx.dispatch.findUniqueOrThrow({
        where: { id },
        include: {
          items: true,
          operation: true,
          rescueTeam: true,
          allocation: { include: { items: true } },
        },
      });
      requireOpenOperation(dispatch.operation.status, true);
      if (
        dispatch.status !== "PREPARING" ||
        !dispatch.rescueTeam.isActive ||
        !activeAllocations.some((state) => state === dispatch.allocation.status)
      ) {
        throw new AppError(
          409,
          "DISPATCH_INELIGIBLE",
          "Only a prepared dispatch with active reservations can be sent.",
        );
      }
      for (const line of dispatch.items) {
        const item = dispatch.allocation.items.find(
          (row) => row.id === line.allocationItemId,
        );
        if (!item || line.expectedQty > activeReservation(item)) {
          throw new AppError(
            409,
            "RESERVATION_QUANTITY",
            "The reserved quantity is no longer sufficient for this dispatch.",
          );
        }
        await checkStock(tx, item);
        await transferDeliveryStock(
          tx,
          actor,
          id,
          line,
          line.expectedQty,
          "RESERVED",
          "IN_TRANSIT",
          "DISPATCH",
          data.handoverNotes,
          hash,
        );
        item.dispatchedQty = (item.dispatchedQty ?? 0) + line.expectedQty;
        await tx.allocationItem.update({
          where: { id: item.id },
          data: { dispatchedQty: item.dispatchedQty },
        });
        if (item.resourceRequestId) {
          const request = await tx.resourceRequest.findUniqueOrThrow({
            where: { id: item.resourceRequestId },
          });
          if (
            request.fulfilledQty < line.expectedQty ||
            request.status === "CANCELLED"
          ) {
            throw new AppError(
              409,
              "REQUEST_QUANTITY",
              "The request no longer holds this reservation.",
            );
          }
          await tx.resourceRequest.update({
            where: { id: request.id },
            data: {
              fulfilledQty: request.fulfilledQty - line.expectedQty,
              dispatchedQty: (request.dispatchedQty ?? 0) + line.expectedQty,
            },
          });
        }
      }
      await tx.allocation.update({
        where: { id: dispatch.allocationId },
        data: { status: allocationStatus(dispatch.allocation.items) },
      });
      const handoverTime = new Date();
      const updated = await tx.dispatch.update({
        where: { id },
        data: {
          status: "IN_TRANSIT",
          dispatchedById: actor.id,
          dispatchedAt: handoverTime,
          version: { increment: 1 },
        },
      });
      await dispatchEvent(tx, actor, id, "DISPATCH_SENT", {
        notes: data.handoverNotes,
        dispatchedAt: handoverTime.toISOString(),
        lines: dispatch.items.map(({ id, resourceId, expectedQty }) => ({
          id,
          resourceId,
          quantity: expectedQty,
        })),
      });
      return updated;
    },
  );
}

export function cancelDispatch(
  actor: Actor,
  rawId: string,
  key: unknown,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const data = dispatchCancel.parse(input);
  return deliveryWrite(
    actor,
    "AUTHORITY",
    key,
    { action: "cancel", id, data },
    async (tx) => {
      const dispatch = await tx.dispatch.findUniqueOrThrow({ where: { id } });
      if (dispatch.status !== "PREPARING")
        throw new AppError(
          409,
          "HANDOVER_RECORDED",
          "Only a prepared dispatch can be cancelled.",
        );
      const updated = await tx.dispatch.update({
        where: { id },
        data: { status: "CANCELLED", version: { increment: 1 } },
      });
      await dispatchEvent(tx, actor, id, "DISPATCH_CANCELLED", {
        reason: data.reason,
      });
      return updated;
    },
  );
}
