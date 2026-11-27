import "server-only";
import type { Prisma, OperationStatus } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import { inventoryId } from "@/validators/inventory";
import {
  operationCreate,
  operationPatch,
  requestCreate,
  requestPatch,
  teamAssignment,
  teamCreate,
  teamPatch,
} from "@/validators/operations";
import { parseStockQuantity } from "./inventory-write";
import { audit, lockedWrite } from "./locked-write";
import type { Actor } from "./users";
import { unfinishedDispatches } from "./delivery-transactions";

export const openOperations = ["PLANNED", "ACTIVE", "ON_HOLD"] as const;
export const activeAllocations = ["RESERVED", "PARTIALLY_RELEASED"] as const;
export const reservableOperations = ["PLANNED", "ACTIVE"] as const;

export function newCode(prefix: string) {
  return `${prefix}-${randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
}

export function requireOpenOperation(
  status: OperationStatus,
  reserving = false,
) {
  const eligible: readonly OperationStatus[] = reserving
    ? reservableOperations
    : openOperations;
  if (!eligible.includes(status)) {
    throw new AppError(
      409,
      "OPERATION_INELIGIBLE",
      reserving
        ? "Reserve stock for a planned or active operation."
        : "This operation is closed.",
    );
  }
}

export async function createTeam(actor: Actor, input: unknown) {
  const data = teamCreate.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    const team = await tx.rescueTeam.create({ data });
    await audit(tx, actor, "RESCUE_TEAM_CREATED", "RescueTeam", team.id, {
      code: team.code,
    });
    return team;
  });
}

export async function updateTeam(actor: Actor, rawId: string, input: unknown) {
  const id = inventoryId.parse(rawId);
  const data = teamPatch.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    const team = await tx.rescueTeam.findUniqueOrThrow({ where: { id } });
    if (
      team.operationalStatus === "ASSIGNED" &&
      (data.isActive === false || data.operationalStatus)
    ) {
      throw new AppError(
        409,
        "TEAM_ASSIGNED",
        "End the operation assignment before changing this team’s availability.",
      );
    }
    const updated = await tx.rescueTeam.update({ where: { id }, data });
    await audit(tx, actor, "RESCUE_TEAM_UPDATED", "RescueTeam", id, {
      fields: Object.keys(data),
      isActive: updated.isActive,
    });
    return updated;
  });
}

export async function createOperation(actor: Actor, input: unknown) {
  const data = operationCreate.parse(input);
  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    await tx.area.findUniqueOrThrow({ where: { id: data.areaId } });
    const operation = await tx.rescueOperation.create({
      data: {
        ...data,
        operationCode: data.operationCode ?? newCode("OP"),
        createdById: actor.id,
      },
    });
    await audit(
      tx,
      actor,
      "RESCUE_OPERATION_CREATED",
      "RescueOperation",
      operation.id,
      { areaId: data.areaId, priority: data.priority },
    );
    return operation;
  });
}

export async function updateOperation(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const data = operationPatch.parse(input);
  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    const current = await tx.rescueOperation.findUniqueOrThrow({
      where: { id },
    });
    requireOpenOperation(current.status);
    const closing = data.status === "COMPLETED" || data.status === "CANCELLED";
    let releasedTeams: string[] = [];
    if (closing) {
      if (
        await tx.dispatch.findFirst({
          where: { operationId: id, status: { in: [...unfinishedDispatches] } },
          select: { id: true },
        })
      ) {
        throw new AppError(
          409,
          "DISPATCH_UNFINISHED",
          "Finish delivery reconciliation before closing this operation.",
        );
      }

      if (
        await tx.allocationItem.findFirst({
          where: {
            allocation: {
              operationId: id,
              status: { in: [...activeAllocations] },
            },
          },
          select: { id: true },
        })
      ) {
        throw new AppError(
          409,
          "ACTIVE_RESERVATIONS",
          "Release or cancel all active reservations before closing this operation.",
        );
      }
      const assignments = await tx.operationTeam.findMany({
        where: { operationId: id, isActive: true },
        select: { rescueTeamId: true },
      });
      releasedTeams = assignments.map((assignment) => assignment.rescueTeamId);
      await tx.operationTeam.updateMany({
        where: { operationId: id, isActive: true },
        data: { isActive: false },
      });
      await tx.rescueTeam.updateMany({
        where: { id: { in: releasedTeams }, operationalStatus: "ASSIGNED" },
        data: { operationalStatus: "AVAILABLE" },
      });
    }
    const operation = await tx.rescueOperation.update({ where: { id }, data });
    await audit(tx, actor, "RESCUE_OPERATION_UPDATED", "RescueOperation", id, {
      fields: Object.keys(data),
      beforeStatus: current.status,
      status: operation.status,
      priority: operation.priority,
      releasedTeams,
    });
    return operation;
  });
}

export async function ensureTeamAssignment(
  tx: Prisma.TransactionClient,
  actor: Actor,
  operationId: string,
  rescueTeamId: string,
) {
  const team = await tx.rescueTeam.findUniqueOrThrow({
    where: { id: rescueTeamId },
  });
  if (!team.isActive || team.operationalStatus === "UNAVAILABLE") {
    throw new AppError(
      409,
      "TEAM_UNAVAILABLE",
      "Choose an active, available rescue team.",
    );
  }
  const existing = await tx.operationTeam.findFirst({
    where: { rescueTeamId, isActive: true },
  });
  if (existing?.operationId === operationId) return existing;
  if (existing)
    throw new AppError(
      409,
      "TEAM_ASSIGNED",
      "This team is assigned to another open operation.",
    );
  const assignment = await tx.operationTeam.upsert({
    where: { operationId_rescueTeamId: { operationId, rescueTeamId } },
    create: { operationId, rescueTeamId },
    update: { isActive: true },
  });
  await tx.rescueTeam.update({
    where: { id: rescueTeamId },
    data: { operationalStatus: "ASSIGNED" },
  });
  await audit(
    tx,
    actor,
    "RESCUE_TEAM_ASSIGNED",
    "RescueOperation",
    operationId,
    { rescueTeamId },
  );
  return assignment;
}

export async function changeTeamAssignment(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const operationId = inventoryId.parse(rawId);
  const { rescueTeamId, action } = teamAssignment.parse(input);
  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    const operation = await tx.rescueOperation.findUniqueOrThrow({
      where: { id: operationId },
    });
    requireOpenOperation(operation.status, action === "ASSIGN");
    if (action === "ASSIGN")
      return ensureTeamAssignment(tx, actor, operationId, rescueTeamId);
    const where = { operationId_rescueTeamId: { operationId, rescueTeamId } };
    const assignment = await tx.operationTeam.findUniqueOrThrow({ where });
    if (!assignment.isActive) return assignment;
    if (
      await tx.allocation.findFirst({
        where: {
          operationId,
          rescueTeamId,
          status: { in: [...activeAllocations] },
        },
        select: { id: true },
      })
    )
      throw new AppError(
        409,
        "ACTIVE_RESERVATIONS",
        "Release this team’s reservations before ending its assignment.",
      );
    if (
      await tx.dispatch.findFirst({
        where: {
          operationId,
          rescueTeamId,
          status: { in: [...unfinishedDispatches] },
        },
        select: { id: true },
      })
    ) {
      throw new AppError(
        409,
        "DISPATCH_UNFINISHED",
        "Finish the team’s delivery reconciliation before ending this assignment.",
      );
    }
    const updated = await tx.operationTeam.update({
      where,
      data: { isActive: false },
    });
    await tx.rescueTeam.update({
      where: { id: rescueTeamId },
      data: { operationalStatus: "AVAILABLE" },
    });
    await audit(
      tx,
      actor,
      "RESCUE_TEAM_UNASSIGNED",
      "RescueOperation",
      operationId,
      { rescueTeamId },
    );
    return updated;
  });
}

export function requestStatus(requestedQty: number, fulfilledQty: number) {
  if (!fulfilledQty) return "PENDING";
  return requestedQty === fulfilledQty ? "ALLOCATED" : "PARTIALLY_ALLOCATED";
}

export async function createResourceRequest(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const operationId = inventoryId.parse(rawId);
  const { resourceId, requestedQty, notes } = requestCreate.parse(input);
  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    const operation = await tx.rescueOperation.findUniqueOrThrow({
      where: { id: operationId },
    });
    requireOpenOperation(operation.status);
    const resource = await tx.resource.findUniqueOrThrow({
      where: { id: resourceId },
    });
    if (!resource.isActive)
      throw new AppError(
        409,
        "INACTIVE_RESOURCE",
        "Select an active resource.",
      );
    const quantity = parseStockQuantity(requestedQty, resource.unit);
    const request = await tx.resourceRequest.create({
      data: {
        operationId,
        resourceId,
        requestedQty: quantity,
        requestedById: actor.id,
        notes,
      },
    });
    await audit(
      tx,
      actor,
      "RESOURCE_REQUEST_CREATED",
      "ResourceRequest",
      request.id,
      { operationId, resourceId, requestedQty: quantity },
    );
    return request;
  });
}

export async function updateResourceRequest(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const patch = requestPatch.parse(input);
  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    const current = await tx.resourceRequest.findUniqueOrThrow({
      where: { id },
      include: { resource: true, operation: { select: { status: true } } },
    });
    requireOpenOperation(current.operation.status);
    if (current.status === "CANCELLED")
      throw new AppError(
        409,
        "REQUEST_CANCELLED",
        "This resource request is cancelled.",
      );
    const requestedQty =
      patch.requestedQty === undefined
        ? current.requestedQty
        : parseStockQuantity(patch.requestedQty, current.resource.unit);
    if (
      requestedQty < current.fulfilledQty + (current.dispatchedQty ?? 0) ||
      (patch.status === "CANCELLED" &&
        current.fulfilledQty + (current.dispatchedQty ?? 0) > 0)
    ) {
      throw new AppError(
        409,
        "ACTIVE_RESERVATIONS",
        "Release the active reservations before reducing or cancelling this request.",
      );
    }
    const status =
      patch.status ??
      requestStatus(
        requestedQty,
        current.fulfilledQty + (current.dispatchedQty ?? 0),
      );
    const request = await tx.resourceRequest.update({
      where: { id },
      data: { requestedQty, status, notes: patch.notes },
    });
    await audit(tx, actor, "RESOURCE_REQUEST_UPDATED", "ResourceRequest", id, {
      requestedQty,
      status,
      fields: Object.keys(patch),
    });
    return request;
  });
}
