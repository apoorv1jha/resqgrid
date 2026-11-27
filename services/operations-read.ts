import "server-only";
import type { Prisma, ResourceUnit } from "@prisma/client";
import type { z } from "zod";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { inventoryId } from "@/validators/inventory";
import {
  allocationQuery,
  operationsQuery,
  requestsQuery,
  teamQuery,
} from "@/validators/operations";
import { openOperations, activeAllocations } from "./operations";
import { pageOf, utcToday } from "./inventory-read";
import type { Actor } from "./users";
import { activeReservation, preparedByItem } from "./dispatch-reservations";

const recent = [{ createdAt: "desc" }, { id: "desc" }] as const;
const nameOrder = [{ name: "asc" }, { id: "asc" }] as const;
const areaInfo = { id: true, name: true, district: true, state: true } as const;
const teamInfo = {
  id: true,
  name: true,
  code: true,
  organizationType: true,
  baseLocation: true,
  operationalStatus: true,
  isActive: true,
  updatedAt: true,
  createdAt: true,
} as const;
const resourceInfo = {
  id: true,
  name: true,
  sku: true,
  unit: true,
  isActive: true,
} as const;
const operationInfo = {
  id: true,
  operationCode: true,
  title: true,
  areaId: true,
  status: true,
  priority: true,
  area: { select: areaInfo },
} as const;
const requestInclude = {
  resource: { select: resourceInfo },
} satisfies Prisma.ResourceRequestInclude;
const allocationInclude = {
  operation: { select: operationInfo },
  rescueTeam: { select: teamInfo },
} satisfies Prisma.AllocationInclude;
const allocationDetailInclude = {
  ...allocationInclude,
  items: {
    orderBy: { id: "asc" as const },
    include: {
      resource: { select: resourceInfo },
      inventoryLocation: { select: { name: true, code: true, district: true } },
      inventoryBatch: { select: { batchNumber: true, expiryDate: true } },
    },
  },
} satisfies Prisma.AllocationInclude;

const contains = (value: string) => ({
  contains: value,
  mode: "insensitive" as const,
});

function operationScope(
  actor: Actor,
  areaId?: string,
): Prisma.RescueOperationWhereInput {
  return {
    areaId,
    ...(actor.role === "GROUND_OFFICER"
      ? {
          area: { assignments: { some: { officerId: actor.id } } },
        }
      : {}),
  };
}

function teamScope(actor: Actor): Prisma.RescueTeamWhereInput {
  return actor.role === "GROUND_OFFICER"
    ? { assignments: { some: { operation: operationScope(actor) } } }
    : {};
}

function teamSelect(actor: Actor) {
  const contacts = actor.role !== "GROUND_OFFICER";
  return { ...teamInfo, contactPerson: contacts, contactPhone: contacts };
}

export async function listTeams(actor: Actor, input: unknown) {
  const query = teamQuery.parse(input);
  const where: Prisma.RescueTeamWhereInput = {
    ...teamScope(actor),
    organizationType: query.organizationType,
    operationalStatus: query.status,
    isActive: query.active === undefined ? undefined : query.active === "true",
    ...(query.search
      ? {
          OR: [
            { name: contains(query.search) },
            { code: contains(query.search) },
          ],
        }
      : {}),
  };
  return pageOf(
    query,
    (page) =>
      prisma.rescueTeam.findMany({
        where,
        select: teamSelect(actor),
        orderBy: [...nameOrder],
        ...page,
      }),
    () => prisma.rescueTeam.count({ where }),
  );
}

export async function getTeam(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const team = await prisma.rescueTeam.findFirst({
    where: { ...teamScope(actor), id },
    select: teamSelect(actor),
  });
  if (!team) throw new AppError(404, "NOT_FOUND", "Rescue team not found.");
  return team;
}

export async function listOperations(actor: Actor, input: unknown) {
  const query = operationsQuery.parse(input);
  const where: Prisma.RescueOperationWhereInput = {
    ...operationScope(actor, query.areaId),
    status: query.status,
    priority: query.priority,
    ...(query.search
      ? {
          OR: [
            { title: contains(query.search) },
            { operationCode: contains(query.search) },
          ],
        }
      : {}),
  };
  return pageOf(
    query,
    (page) =>
      prisma.rescueOperation.findMany({
        where,
        select: { ...operationInfo, createdAt: true },
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.rescueOperation.count({ where }),
  );
}

export async function getOperation(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const operation = await prisma.rescueOperation.findFirst({
    where: { ...operationScope(actor), id },
    select: {
      ...operationInfo,
      description: true,
      createdAt: true,
      updatedAt: true,
      teams: {
        select: { rescueTeam: { select: teamInfo }, isActive: true },
        orderBy: { id: "asc" },
      },
    },
  });
  if (!operation)
    throw new AppError(404, "NOT_FOUND", "Rescue operation not found.");
  return operation;
}

async function usableStock(
  tx: Prisma.TransactionClient,
  resourceIds: string[],
) {
  const totals = new Map<string, number>();
  if (!resourceIds.length) return totals;
  const today = utcToday();
  const balances = await tx.inventoryStock.findMany({
    where: {
      resourceId: { in: resourceIds },
      availableQty: { gt: 0 },
      resource: { isActive: true },
      location: { isActive: true },
    },
    select: {
      resourceId: true,
      availableQty: true,
      batch: { select: { expiryDate: true } },
    },
  });
  for (const balance of balances) {
    if (!balance.batch?.expiryDate || balance.batch.expiryDate >= today) {
      totals.set(
        balance.resourceId,
        (totals.get(balance.resourceId) ?? 0) + balance.availableQty,
      );
    }
  }
  return totals;
}

export async function listRequests(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const operationId = inventoryId.parse(rawId);
  await getOperation(actor, operationId);
  const query = requestsQuery.parse(input);
  const where = { operationId, operation: operationScope(actor) };
  const result = await pageOf(
    query,
    (page) =>
      prisma.resourceRequest.findMany({
        where,
        include: requestInclude,
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.resourceRequest.count({ where }),
  );
  const availability =
    actor.role === "GROUND_OFFICER"
      ? null
      : await usableStock(prisma, [
          ...new Set(result.data.map((request) => request.resourceId)),
        ]);
  return {
    ...result,
    data: result.data.map((request) => ({
      ...request,
      remainingQty:
        request.status === "CANCELLED"
          ? 0
          : Math.max(
              0,
              request.requestedQty -
                request.fulfilledQty -
                (request.dispatchedQty ?? 0),
            ),
      ...(availability
        ? { usableQty: availability.get(request.resourceId) ?? 0 }
        : {}),
    })),
  };
}

function allocationWhere(
  actor: Actor,
  query: z.infer<typeof allocationQuery>,
): Prisma.AllocationWhereInput {
  const to = query.to ? new Date(query.to) : undefined;
  if (to) to.setUTCDate(to.getUTCDate() + 1);
  return {
    operation: operationScope(actor, query.areaId),
    operationId: query.operationId,
    rescueTeamId: query.rescueTeamId,
    ...(query.resourceId
      ? { items: { some: { resourceId: query.resourceId } } }
      : {}),
    status: query.status,
    ...(query.from || to
      ? {
          createdAt: {
            gte: query.from ? new Date(query.from) : undefined,
            lt: to,
          },
        }
      : {}),
    ...(query.search ? { allocationCode: contains(query.search) } : {}),
  };
}

export async function listAllocations(actor: Actor, input: unknown) {
  const query = allocationQuery.parse(input);
  const where = allocationWhere(actor, query);
  return pageOf(
    query,
    (page) =>
      prisma.allocation.findMany({
        where,
        include: allocationInclude,
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.allocation.count({ where }),
  );
}

export async function getAllocation(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const allocation = await prisma.allocation.findFirst({
    where: { id, operation: operationScope(actor) },
    include: allocationDetailInclude,
  });
  if (!allocation)
    throw new AppError(404, "NOT_FOUND", "Allocation not found.");
  const prepared = await preparedByItem(
    prisma,
    allocation.items.map((item) => item.id),
  );
  return {
    ...allocation,
    items: allocation.items.map((item) => ({
      ...item,
      reservedQty: activeReservation(item),
      dispatchableQty: activeReservation(item) - (prepared.get(item.id) ?? 0),
    })),
  };
}

export async function listAllocationEvents(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const { id } = await getAllocation(actor, rawId);
  if (actor.role === "GROUND_OFFICER")
    throw new AppError(
      403,
      "FORBIDDEN",
      "Allocation events are available to administrators and authorities.",
    );
  const query = requestsQuery.parse(input);
  const where = { allocationId: id };
  return pageOf(
    query,
    (page) =>
      prisma.allocationEvent.findMany({
        where,
        include: { actor: { select: { name: true } } },
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.allocationEvent.count({ where }),
  );
}

export async function operationOptions(actor: Actor) {
  const [areas, teams, operations, resources] = await Promise.all([
    prisma.area.findMany({
      where:
        actor.role === "GROUND_OFFICER"
          ? { assignments: { some: { officerId: actor.id } } }
          : {},
      select: areaInfo,
      orderBy: [...nameOrder],
    }),
    prisma.rescueTeam.findMany({
      where: teamScope(actor),
      select: teamInfo,
      orderBy: [...nameOrder],
    }),
    prisma.rescueOperation.findMany({
      where: operationScope(actor),
      select: operationInfo,
      orderBy: [{ title: "asc" }, { id: "asc" }],
    }),
    prisma.resource.findMany({
      where:
        actor.role === "GROUND_OFFICER"
          ? {
              allocationItems: {
                some: { allocation: { operation: operationScope(actor) } },
              },
            }
          : {},
      select: resourceInfo,
      orderBy: [...nameOrder],
    }),
  ]);
  return { areas, teams, operations, resources };
}

export async function allocationSummary(actor: Actor, input: unknown) {
  const query = allocationQuery.parse(input);
  const where = allocationWhere(actor, query);
  const operationWhere = {
    ...operationScope(actor, query.areaId),
    id: query.operationId,
  };
  return prisma.$transaction(async (tx) => {
    const totalOperations = await tx.rescueOperation.count({
      where: operationWhere,
    });
    const activeOperations = await tx.rescueOperation.count({
      where: { ...operationWhere, status: "ACTIVE" },
    });
    const requestRows = await tx.resourceRequest.findMany({
      where: {
        resourceId: query.resourceId,
        status: { in: ["PENDING", "PARTIALLY_ALLOCATED"] },
        operation: { ...operationWhere, status: { in: [...openOperations] } },
      },
      include: requestInclude,
    });
    const activeWhere: Prisma.AllocationWhereInput = {
      ...where,
      status: {
        in: query.status
          ? [...activeAllocations].filter((status) => status === query.status)
          : [...activeAllocations],
      },
    };
    const activeCount = await tx.allocation.count({ where: activeWhere });
    const items = await tx.allocationItem.findMany({
      where: { allocation: activeWhere, resourceId: query.resourceId },
      select: {
        quantity: true,
        releasedQty: true,
        dispatchedQty: true,
        resource: { select: { unit: true } },
      },
    });
    const recentAllocations = await tx.allocation.findMany({
      where,
      include: allocationInclude,
      orderBy: [...recent],
      take: 5,
    });
    const recentActivity =
      actor.role === "GROUND_OFFICER"
        ? []
        : await tx.allocationEvent.findMany({
            where: { allocation: where },
            select: {
              id: true,
              allocationId: true,
              eventType: true,
              createdAt: true,
              allocation: { select: { allocationCode: true } },
            },
            orderBy: [...recent],
            take: 8,
          });
    const byUnit = new Map<ResourceUnit, number>();
    for (const item of items)
      byUnit.set(
        item.resource.unit,
        (byUnit.get(item.resource.unit) ?? 0) + activeReservation(item),
      );
    const remaining = new Map<
      string,
      {
        resource: (typeof requestRows)[number]["resource"];
        remainingQty: number;
      }
    >();
    for (const request of requestRows)
      remaining.set(request.resourceId, {
        resource: request.resource,
        remainingQty:
          (remaining.get(request.resourceId)?.remainingQty ?? 0) +
          request.requestedQty -
          request.fulfilledQty -
          (request.dispatchedQty ?? 0),
      });
    const availability =
      actor.role === "GROUND_OFFICER"
        ? null
        : await usableStock(tx, [...remaining.keys()]);
    const shortages = availability
      ? [...remaining.values()]
          .map(({ resource, remainingQty }) => {
            const usableQty = availability.get(resource.id) ?? 0;
            return {
              resource,
              remainingQty,
              usableQty,
              shortageQty: Math.max(0, remainingQty - usableQty),
            };
          })
          .filter((row) => row.shortageQty > 0)
      : [];
    return {
      totalOperations,
      activeOperations,
      activeAllocations: activeCount,
      pendingRequests: requestRows.length,
      reservedByUnit: [...byUnit].map(([unit, quantity]) => ({
        unit,
        quantity,
      })),
      shortages,
      recentAllocations,
      recentActivity,
    };
  });
}
