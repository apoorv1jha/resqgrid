import "server-only";
import type { DispatchStatus, Prisma, ResourceUnit } from "@prisma/client";
import type { z } from "zod";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { inventoryId } from "@/validators/inventory";
import {
  deliveryPage,
  discrepancyQuery,
  dispatchQuery,
  dispatchStatuses,
} from "@/validators/deliveries";
import { pageOf } from "./inventory-read";
import { awaitingReceipt } from "./delivery-transactions";
import { activeAllocations, reservableOperations } from "./operations";
import type { Actor } from "./users";

const recent = [{ createdAt: "desc" }, { id: "desc" }] as const;
const resource = { id: true, name: true, sku: true, unit: true } as const;
const photo = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
} as const;
const visibleToOfficer = dispatchStatuses.filter(
  (status) => status !== "PREPARING" && status !== "CANCELLED",
);
const dispatchHeader = {
  allocation: { select: { id: true, allocationCode: true } },
  operation: { select: { id: true, title: true, operationCode: true } },
  rescueTeam: {
    select: { id: true, name: true, code: true, organizationType: true },
  },
  destinationArea: {
    select: { id: true, name: true, district: true, state: true },
  },
} satisfies Prisma.DispatchInclude;
const dispatchItems = {
  orderBy: { id: "asc" as const },
  include: {
    resource: { select: resource },
    inventoryLocation: { select: { name: true, code: true } },
    inventoryBatch: { select: { batchNumber: true } },
  },
};
const verificationHeader = {
  officer: { select: { name: true } },
  evidence: { select: photo },
  items: {
    include: { dispatchItem: { select: { resource: { select: resource } } } },
    orderBy: { id: "asc" as const },
  },
} satisfies Prisma.DeliveryVerificationInclude;
const discrepancyHeader = {
  dispatch: {
    select: {
      id: true,
      dispatchCode: true,
      destinationArea: { select: { name: true } },
      operation: { select: { title: true } },
    },
  },
  dispatchItem: {
    select: {
      resourceId: true,
      resource: { select: resource },
      unresolvedQty: true,
    },
  },
} satisfies Prisma.DeliveryDiscrepancyInclude;

type Filters = Omit<z.infer<typeof dispatchQuery>, "status">;
function dateRange(from?: string, to?: string) {
  const end = to ? new Date(to) : undefined;
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  return from || end
    ? { gte: from ? new Date(from) : undefined, lt: end }
    : undefined;
}

function dispatchWhere(
  actor: Actor,
  query?: Partial<Filters>,
  statuses?: readonly DispatchStatus[],
): Prisma.DispatchWhereInput {
  const officer = actor.role === "GROUND_OFFICER";
  return {
    destinationAreaId: query?.areaId,
    operationId: query?.operationId,
    rescueTeamId: query?.rescueTeamId,
    createdAt: dateRange(query?.from, query?.to),
    ...(query?.search
      ? { dispatchCode: { contains: query.search, mode: "insensitive" } }
      : {}),
    ...(query?.resourceId
      ? { items: { some: { resourceId: query.resourceId } } }
      : {}),
    ...(officer
      ? { destinationArea: { assignments: { some: { officerId: actor.id } } } }
      : {}),
    status: officer
      ? {
          in: visibleToOfficer.filter(
            (status) => !statuses || statuses.includes(status),
          ),
        }
      : statuses
        ? { in: [...statuses] }
        : undefined,
  };
}

export async function listDispatches(
  actor: Actor,
  input: unknown,
  pending = false,
) {
  const query = dispatchQuery.parse(input);
  const statuses = pending
    ? awaitingReceipt.filter(
        (status) => !query.status || status === query.status,
      )
    : query.status
      ? [query.status]
      : undefined;
  const where = dispatchWhere(actor, query, statuses);
  return pageOf(
    query,
    (page) =>
      prisma.dispatch.findMany({
        where,
        include: { ...dispatchHeader, _count: { select: { items: true } } },
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.dispatch.count({ where }),
  );
}

export async function getDispatch(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const result = await prisma.dispatch.findFirst({
    where: { ...dispatchWhere(actor), id },
    include: { ...dispatchHeader, items: dispatchItems },
  });
  if (!result) throw new AppError(404, "NOT_FOUND", "Dispatch not found.");
  return {
    ...result,
    items: result.items.map((item) => ({
      ...item,
      outstandingQty: item.expectedQty - item.verifiedReceivedQty,
      usableReceivedQty: item.verifiedReceivedQty - item.damagedReceivedQty,
    })),
  };
}

export async function listVerifications(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  await getDispatch(actor, id);
  const query = deliveryPage.parse(input);
  const where = { dispatchId: id, dispatch: dispatchWhere(actor) };
  return pageOf(
    query,
    (page) =>
      prisma.deliveryVerification.findMany({
        where,
        include: verificationHeader,
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.deliveryVerification.count({ where }),
  );
}

export async function listDispatchEvents(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  await getDispatch(actor, id);
  const query = deliveryPage.parse(input);
  const where = { dispatchId: id, dispatch: dispatchWhere(actor) };
  return pageOf(
    query,
    (page) =>
      prisma.dispatchEvent.findMany({
        where,
        include: { actor: { select: { name: true } } },
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.dispatchEvent.count({ where }),
  );
}

export async function listDiscrepancies(actor: Actor, input: unknown) {
  const query = discrepancyQuery.parse(input);
  const where: Prisma.DeliveryDiscrepancyWhereInput = {
    dispatch: dispatchWhere(actor, query),
    status: query.status,
    discrepancyType: query.type,
    ...(query.resourceId
      ? { dispatchItem: { resourceId: query.resourceId } }
      : {}),
  };
  return pageOf(
    query,
    (page) =>
      prisma.deliveryDiscrepancy.findMany({
        where,
        include: discrepancyHeader,
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.deliveryDiscrepancy.count({ where }),
  );
}

export async function getDiscrepancy(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const result = await prisma.deliveryDiscrepancy.findFirst({
    where: { id, dispatch: dispatchWhere(actor) },
    include: {
      ...discrepancyHeader,
      verification: { include: verificationHeader },
      reportedBy: { select: { name: true } },
      reviewedBy: { select: { name: true } },
    },
  });
  if (!result) throw new AppError(404, "NOT_FOUND", "Discrepancy not found.");
  return result;
}

export async function dispatchOptions(actor: Actor) {
  const scope = dispatchWhere(actor);
  const officer = actor.role === "GROUND_OFFICER";
  const [areas, operations, teams, resources] = await Promise.all([
    prisma.area.findMany({
      where: officer ? { assignments: { some: { officerId: actor.id } } } : {},
      select: { id: true, name: true, district: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.rescueOperation.findMany({
      where: officer ? { dispatches: { some: scope } } : {},
      select: { id: true, title: true },
      orderBy: [{ title: "asc" }, { id: "asc" }],
    }),
    prisma.rescueTeam.findMany({
      where: officer ? { dispatches: { some: scope } } : {},
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.resource.findMany({
      where: officer ? { dispatchItems: { some: { dispatch: scope } } } : {},
      select: resource,
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ]);
  return {
    areas,
    operations: operations.map((row) => ({ id: row.id, name: row.title })),
    teams,
    resources,
  };
}

export async function eligibleDispatchAllocations() {
  const rows = await prisma.allocation.findMany({
    where: {
      status: { in: [...activeAllocations] },
      operation: { status: { in: [...reservableOperations] } },
      rescueTeam: { isActive: true },
    },
    select: {
      id: true,
      allocationCode: true,
      operation: { select: { title: true } },
    },
    orderBy: [...recent],
  });
  return rows.map((row) => ({
    id: row.id,
    name: `${row.allocationCode} · ${row.operation.title}`,
  }));
}

export async function deliveryNotifications(actor: Actor, input: unknown) {
  const query = deliveryPage.parse(input);
  const where: Prisma.DispatchEventWhereInput = {
    dispatch: dispatchWhere(actor),
    eventType: {
      in: [
        "DISPATCH_CREATED",
        "DISPATCH_SENT",
        "DELIVERY_VERIFIED",
        "PARTIAL_DELIVERY",
        "SHORTAGE_REPORTED",
        "DAMAGE_REPORTED",
        "EXCESS_REPORTED",
        "ISSUE_REPORTED",
        "REVERIFICATION_REQUESTED",
        "DISCREPANCY_RESOLVED",
      ],
    },
  };
  if (actor.role === "GROUND_OFFICER") {
    where.eventType = {
      in: [
        "DISPATCH_SENT",
        "PARTIAL_DELIVERY",
        "REVERIFICATION_REQUESTED",
        "DISCREPANCY_RESOLVED",
      ],
    };
  }
  return pageOf(
    query,
    (page) =>
      prisma.dispatchEvent.findMany({
        where,
        select: {
          id: true,
          eventType: true,
          createdAt: true,
          metadata: true,
          dispatch: {
            select: {
              id: true,
              dispatchCode: true,
              destinationArea: { select: { name: true } },
            },
          },
        },
        orderBy: [...recent],
        ...page,
      }),
    () => prisma.dispatchEvent.count({ where }),
  );
}

export async function deliverySummary(actor: Actor, input: unknown) {
  const query = dispatchQuery.parse(input);
  const scope = dispatchWhere(
    actor,
    query,
    query.status ? [query.status] : undefined,
  );
  return prisma.$transaction(async (tx) => {
    const rows = await tx.dispatch.findMany({
      where: scope,
      select: {
        id: true,
        status: true,
        dispatchedAt: true,
        _count: {
          select: {
            items: query.resourceId
              ? { where: { resourceId: query.resourceId } }
              : true,
          },
        },
      },
    });
    const ids = rows.map((row) => row.id);
    const discrepancies = await tx.deliveryDiscrepancy.findMany({
      where: {
        dispatchId: { in: ids },
        ...(query.resourceId
          ? { dispatchItem: { resourceId: query.resourceId } }
          : {}),
      },
      select: {
        discrepancyType: true,
        status: true,
        reportedQty: true,
        remainingQty: true,
        dispatchItem: { select: { resource: { select: resource } } },
      },
    });
    const verificationScope = {
      dispatchId: { in: ids },
      ...(actor.role === "GROUND_OFFICER" ? { officerId: actor.id } : {}),
    };
    const completedVerifications = await tx.deliveryVerification.count({
      where: { ...verificationScope, status: "VERIFIED" },
    });
    const recentVerifications = await tx.deliveryVerification.findMany({
      where: verificationScope,
      select: {
        id: true,
        status: true,
        observedAt: true,
        dispatch: { select: { id: true, dispatchCode: true } },
      },
      orderBy: [...recent],
      take: 8,
    });
    type Quantity = {
      id: string;
      name: string;
      unit: ResourceUnit;
      quantity: number;
    };
    const shortages = new Map<string, Quantity>();
    const damage = new Map<string, Quantity>();
    for (const report of discrepancies) {
      const item = report.dispatchItem.resource;
      const target =
        report.discrepancyType === "DAMAGED"
          ? damage
          : report.discrepancyType === "SHORTAGE" &&
              report.status !== "RESOLVED"
            ? shortages
            : null;
      const quantity =
        report.discrepancyType === "SHORTAGE"
          ? report.remainingQty
          : report.reportedQty;
      if (target && quantity > 0)
        target.set(item.id, {
          id: item.id,
          name: item.name,
          unit: item.unit,
          quantity: (target.get(item.id)?.quantity ?? 0) + quantity,
        });
    }
    return {
      dispatchedItems: rows.reduce(
        (sum, row) => sum + (row.dispatchedAt ? row._count.items : 0),
        0,
      ),
      pendingVerification: rows.filter((row) => row.status === "IN_TRANSIT")
        .length,
      partiallyVerified: rows.filter(
        (row) => row.status === "PARTIALLY_VERIFIED",
      ).length,
      fullyVerified: rows.filter((row) => row.status === "VERIFIED").length,
      completedVerifications,
      openDiscrepancies: discrepancies.filter(
        (row) => row.status !== "RESOLVED",
      ).length,
      shortages: [...shortages.values()],
      damage: [...damage.values()],
      recentVerifications,
    };
  });
}
