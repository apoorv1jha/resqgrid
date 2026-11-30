import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Prisma, type CitizenRequestStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";
import {
  suggestedOperationPriority,
  type PriorityScoreBreakdown,
  type RecommendedResources,
} from "@/lib/rescue/clustering";
import { assertRole } from "@/lib/policy";
import { prisma } from "@/lib/prisma";
import { inventoryId } from "@/validators/inventory";
import {
  citizenRequestStatusUpdateSchema,
  citizenRescueSubmitSchema,
  clusterPlanSchema,
  reclusterDemandSchema,
  trackingLookupSchema,
} from "@/validators/rescue-demand";
import { utcToday } from "./inventory-read";
import { parseStockQuantity } from "./inventory-write";
import { audit, lockedWrite } from "./locked-write";
import { ensureTeamAssignment, newCode } from "./operations";
import type { Actor } from "./users";

import { matchAreaForPoint, recomputeOpenClusters } from "@/lib/rescue/cluster-work";
import { nextRescueStatuses } from "@/lib/rescue/status";

const ACTIVE_REQUEST_STATUSES: CitizenRequestStatus[] = [
  "SUBMITTED",
  "CLUSTERED",
  "TEAM_ASSIGNED",
  "RESCUE_IN_PROGRESS",
];

function newTrackingCode() {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `SOS-${year}-${suffix}`;
}

function maskPhone(phone: string) {
  const digits = phone.replace(/\s+/g, "");
  if (digits.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export async function submitCitizenRescueRequest(input: unknown) {
  const { submissionId, ...data } = citizenRescueSubmitSchema.parse(input);
  const fingerprint = createHash("sha256").update(JSON.stringify(data)).digest("hex");
  const select = {
    id: true, trackingCode: true, status: true, district: true, createdAt: true,
    cluster: { select: { clusterCode: true, priorityScore: true, requestCount: true } },
  } as const;
  const areaId = await matchAreaForPoint(prisma, data.district, data.latitude, data.longitude);
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.citizenRescueRequest.create({
        data: {
          ...data, submissionId, submissionHash: submissionId ? fingerprint : null,
          trackingCode: newTrackingCode(), areaId,
          statusNotes: "Submitted — awaiting grouping.",
          events: { create: { status: "SUBMITTED", note: "SOS received and queued for grouping." } },
        },
        select,
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      if (submissionId) {
        const existing = await prisma.citizenRescueRequest.findUnique({
          where: { submissionId }, select: { ...select, submissionHash: true },
        });
        if (existing) {
          const { submissionHash, ...receipt } = existing;
          if (submissionHash !== fingerprint) {
            throw new AppError(409, "SUBMISSION_CHANGED", "This submission ID already belongs to another request.");
          }
          return receipt;
        }
      }
      if (attempt >= 4) throw error;
    }
  }
}

export async function trackCitizenRescueRequest(rawCode: string) {
  const { code } = trackingLookupSchema.parse({ code: rawCode });
  const record = await prisma.citizenRescueRequest.findUnique({
    where: { trackingCode: code },
    select: {
      trackingCode: true,
      district: true,
      addressLandmark: true,
      category: true,
      urgency: true,
      waterLevel: true,
      peopleCount: true,
      vulnerableCount: true,
      status: true,
      statusNotes: true,
      reporterPhone: true,
      createdAt: true,
      updatedAt: true,
      cluster: {
        select: {
          clusterCode: true,
          priorityScore: true,
          status: true,
          requestCount: true,
        },
      },
      assignedOperation: {
        select: {
          operationCode: true,
          title: true,
          status: true,
          priority: true,
          teams: {
            where: { isActive: true },
            select: {
              rescueTeam: {
                select: { name: true, code: true, organizationType: true },
              },
            },
          },
        },
      },
      events: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          status: true,
          note: true,
          createdAt: true,
        },
      },
    },
  });

  if (!record) {
    throw new AppError(
      404,
      "REQUEST_NOT_FOUND",
      "No rescue request found for that tracking code.",
    );
  }

  return {
    ...record,
    maskedPhone: maskPhone(record.reporterPhone),
    reporterPhone: undefined,
  };
}

export async function publicRescueDemandOverview() {
  const [clusters, activeStats, rescuedCount] = await Promise.all([
    prisma.rescueCluster.findMany({
      where: { status: { not: "RESOLVED" } },
      orderBy: [{ priorityScore: "desc" }, { totalPeople: "desc" }],
      take: 40,
      select: {
        id: true,
        clusterCode: true,
        title: true,
        district: true,
        centroidLat: true,
        centroidLng: true,
        spreadKm: true,
        requestCount: true,
        totalPeople: true,
        vulnerableCount: true,
        criticalCount: true,
        priorityScore: true,
        dominantCategory: true,
        status: true,
        updatedAt: true,
      },
    }),
    prisma.citizenRescueRequest.aggregate({
      where: { status: { in: ACTIVE_REQUEST_STATUSES } },
      _count: { id: true },
      _sum: { peopleCount: true, vulnerableCount: true },
    }),
    prisma.citizenRescueRequest.count({
      where: { status: { in: ["RESCUED", "CLOSED"] } },
    }),
  ]);

  return {
    clusters,
    summary: {
      activeRequests: activeStats._count.id,
      peopleAwaitingRescue: activeStats._sum.peopleCount ?? 0,
      vulnerableAwaitingRescue: activeStats._sum.vulnerableCount ?? 0,
      activeClusters: clusters.length,
      rescuedCount,
    },
  };
}

export async function operatorRescueDemandData(
  actor: Actor,
  filters: { district?: string; includeResolved?: boolean } = {},
) {
  assertRole(actor.role, "ADMIN", "AUTHORITY", "GROUND_OFFICER");

  let officerAreaIds: string[] | null = null;
  if (actor.role === "GROUND_OFFICER") {
    const assignments = await prisma.fieldAssignment.findMany({
      where: { officerId: actor.id },
      select: { areaId: true },
    });
    officerAreaIds = assignments.map((a) => a.areaId);
  }

  const clusterWhere: Prisma.RescueClusterWhereInput = {
    ...(filters.includeResolved ? {} : { status: { not: "RESOLVED" } }),
    ...(filters.district
      ? { district: { equals: filters.district, mode: "insensitive" } }
      : {}),
    ...(officerAreaIds ? { areaId: { in: officerAreaIds } } : {}),
  };

  const requestWhere: Prisma.CitizenRescueRequestWhereInput = {
    ...(filters.includeResolved
      ? {}
      : { status: { in: ACTIVE_REQUEST_STATUSES } }),
    ...(filters.district
      ? { district: { equals: filters.district, mode: "insensitive" } }
      : {}),
    ...(officerAreaIds ? { areaId: { in: officerAreaIds } } : {}),
  };

  const today = utcToday();

  const noTeam: Prisma.CitizenRescueRequestWhereInput = { OR: [
    { assignedOperationId: null }, { assignedOperation: { teams: { none: { isActive: true } } } },
  ] };
  const active = { status: { in: ACTIVE_REQUEST_STATUSES } };
  function queueRows(filter: Prisma.CitizenRescueRequestWhereInput, order: "createdAt" | "updatedAt") {
    return prisma.citizenRescueRequest.findMany({
      where: { AND: [requestWhere, active, filter] },
      orderBy: [{ [order]: "asc" }, { id: "asc" }], take: 25,
      select: { id: true, trackingCode: true, district: true, addressLandmark: true,
        status: true, clusterId: true, assignedOperationId: true, createdAt: true, updatedAt: true },
    });
  }
  const [critical, oldest, stale, clusters, requests, areas, teams, locations, stockRows, resources] =
    await Promise.all([
      actor.role === "AUTHORITY" ? queueRows({ ...noTeam, urgency: "CRITICAL" }, "createdAt") : [],
      actor.role === "AUTHORITY" ? queueRows(noTeam, "createdAt") : [],
      actor.role === "AUTHORITY" ? queueRows({
        assignedOperation: { teams: { some: { isActive: true } } },
        updatedAt: { lte: new Date(Date.now() - 30 * 60_000) },
      }, "updatedAt") : [],
      prisma.rescueCluster.findMany({
        where: clusterWhere,
        orderBy: [{ priorityScore: "desc" }, { totalPeople: "desc" }],
        include: {
          area: { select: { id: true, name: true, district: true, state: true } },
          operation: {
            select: {
              id: true,
              operationCode: true,
              title: true,
              status: true,
              priority: true,
            },
          },
          requests: {
            orderBy: [{ urgency: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              trackingCode: true,
              reporterName: true,
              reporterPhone: true,
              latitude: true,
              longitude: true,
              district: true,
              addressLandmark: true,
              category: true,
              urgency: true,
              waterLevel: true,
              peopleCount: true,
              vulnerableCount: true,
              medicalNeeds: true,
              description: true,
              needsBoat: true,
              needsMedical: true,
              needsFoodWater: true,
              status: true,
              statusNotes: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.citizenRescueRequest.findMany({
        where: requestWhere,
        orderBy: [{ createdAt: "desc" }],
        take: 250,
        select: {
          id: true,
          trackingCode: true,
          reporterName: true,
          reporterPhone: true,
          latitude: true,
          longitude: true,
          district: true,
          addressLandmark: true,
          areaId: true,
          category: true,
          urgency: true,
          waterLevel: true,
          peopleCount: true,
          vulnerableCount: true,
          medicalNeeds: true,
          description: true,
          needsBoat: true,
          needsMedical: true,
          needsFoodWater: true,
          status: true,
          clusterId: true,
          assignedOperationId: true,
          statusNotes: true,
          createdAt: true,
        },
      }),
      prisma.area.findMany({
        orderBy: [{ state: "asc" }, { district: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          district: true,
          state: true,
          latitude: true,
          longitude: true,
        },
      }),
      prisma.rescueTeam.findMany({
        where: { isActive: true },
        orderBy: [{ operationalStatus: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          code: true,
          organizationType: true,
          baseLocation: true,
          latitude: true,
          longitude: true,
          operationalStatus: true,
          contactPerson: actor.role !== "GROUND_OFFICER",
          contactPhone: actor.role !== "GROUND_OFFICER",
        },
      }),
      prisma.inventoryLocation.findMany({
        where: { isActive: true },
        orderBy: [{ name: "asc" }],
        select: {
          id: true,
          name: true,
          code: true,
          address: true,
          district: true,
          state: true,
          latitude: true,
          longitude: true,
          areaId: true,
        },
      }),
      prisma.inventoryStock.findMany({
        where: {
          availableQty: { gt: 0 },
          location: { isActive: true },
          resource: { isActive: true },
          OR: [{ batchId: null }, { batch: { expiryDate: null } }, { batch: { expiryDate: { gte: today } } }],
        },
        select: {
          resourceId: true,
          locationId: true,
          availableQty: true,
          resource: {
            select: { id: true, name: true, sku: true, unit: true },
          },
          location: {
            select: {
              id: true,
              name: true,
              code: true,
              district: true,
              latitude: true,
              longitude: true,
            },
          },
        },
      }),
      prisma.resource.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, sku: true, unit: true },
      }),
    ]);

  // Aggregate usable stock per location & resource
  const depotStockMap = new Map<
    string,
    {
      locationId: string;
      locationName: string;
      locationCode: string;
      district: string;
      latitude: number | null;
      longitude: number | null;
      items: Array<{
        resourceId: string;
        resourceName: string;
        sku: string;
        unit: string;
        availableQty: number;
      }>;
    }
  >();

  for (const row of stockRows) {
    let depot = depotStockMap.get(row.locationId);
    if (!depot) {
      depot = {
        locationId: row.location.id,
        locationName: row.location.name,
        locationCode: row.location.code,
        district: row.location.district,
        latitude: row.location.latitude,
        longitude: row.location.longitude,
        items: [],
      };
      depotStockMap.set(row.locationId, depot);
    }
    const existingItem = depot.items.find((i) => i.resourceId === row.resourceId);
    if (existingItem) {
      existingItem.availableQty += row.availableQty;
    } else {
      depot.items.push({
        resourceId: row.resource.id,
        resourceName: row.resource.name,
        sku: row.resource.sku,
        unit: row.resource.unit,
        availableQty: row.availableQty,
      });
    }
  }

  return {
    attention: { critical, oldest, stale },
    clusters: clusters.map((c) => ({
      ...c,
      scoreBreakdown: c.scoreBreakdown as PriorityScoreBreakdown,
      recommendedResources: c.recommendedResources as RecommendedResources,
    })),
    requests,
    areas,
    teams,
    locations,
    depots: Array.from(depotStockMap.values()),
    resources,
  };
}

export async function dashboardRescueMapData(actor: Actor) {
  assertRole(actor.role, "ADMIN", "AUTHORITY", "GROUND_OFFICER");

  let officerAreaIds: string[] | null = null;
  if (actor.role === "GROUND_OFFICER") {
    const assignments = await prisma.fieldAssignment.findMany({
      where: { officerId: actor.id },
      select: { areaId: true },
    });
    officerAreaIds = assignments.map((assignment) => assignment.areaId);
  }

  const clustersQuery = prisma.rescueCluster.findMany({
    where: {
      status: { not: "RESOLVED" },
      ...(officerAreaIds ? { areaId: { in: officerAreaIds } } : {}),
    },
    orderBy: [{ priorityScore: "desc" }, { totalPeople: "desc" }],
    select: {
      id: true,
      clusterCode: true,
      title: true,
      district: true,
      centroidLat: true,
      centroidLng: true,
      spreadKm: true,
      requestCount: true,
      totalPeople: true,
      vulnerableCount: true,
      criticalCount: true,
      priorityScore: true,
      dominantCategory: true,
      status: true,
      operation: {
        select: { operationCode: true, status: true },
      },
    },
  });
  const requestsQuery = prisma.citizenRescueRequest.findMany({
    where: {
      status: { in: ACTIVE_REQUEST_STATUSES },
      ...(officerAreaIds ? { areaId: { in: officerAreaIds } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 250,
    select: {
      id: true,
      trackingCode: true,
      latitude: true,
      longitude: true,
      district: true,
      category: true,
      urgency: true,
      peopleCount: true,
      status: true,
    },
  });

  if (actor.role === "GROUND_OFFICER") {
    const [clusters, requests] = await Promise.all([
      clustersQuery,
      requestsQuery,
    ]);
    return { clusters, requests, depots: [], teams: [] };
  }

  const [clusters, requests, locations, teams] = await Promise.all([
    clustersQuery,
    requestsQuery,
    prisma.inventoryLocation.findMany({
      where: {
        isActive: true,
        latitude: { not: null },
        longitude: { not: null },
      },
      select: {
        id: true,
        name: true,
        code: true,
        district: true,
        latitude: true,
        longitude: true,
      },
    }),
    prisma.rescueTeam.findMany({
      where: {
        isActive: true,
        latitude: { not: null },
        longitude: { not: null },
      },
      select: {
        id: true,
        name: true,
        code: true,
        organizationType: true,
        operationalStatus: true,
        latitude: true,
        longitude: true,
      },
    }),
  ]);

  return {
    clusters,
    requests,
    depots: locations.flatMap((location) =>
      location.latitude === null || location.longitude === null
        ? []
        : [{ ...location, latitude: location.latitude, longitude: location.longitude }],
    ),
    teams: teams.flatMap((team) =>
      team.latitude === null || team.longitude === null
        ? []
        : [{ ...team, latitude: team.latitude, longitude: team.longitude }],
    ),
  };
}

export async function reclusterRescueDemand(actor: Actor, input: unknown) {
  const { radiusKm } = reclusterDemandSchema.parse(input);
  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    const clusters = await recomputeOpenClusters(tx, radiusKm);
    await audit(
      tx,
      actor,
      "RESCUE_DEMAND_CLUSTERED",
      "RescueCluster",
      clusters[0]?.id ?? actor.id,
      { radiusKm, clusterCount: clusters.length },
    );
    return { radiusKm, clusterCount: clusters.length, clusters };
  });
}

export async function createClusterDeploymentPlan(
  actor: Actor,
  rawClusterId: string,
  input: unknown,
) {
  const clusterId = inventoryId.parse(rawClusterId);
  const data = clusterPlanSchema.parse(input);

  return lockedWrite(actor, "AUTHORITY", async (tx) => {
    const cluster = await tx.rescueCluster.findUniqueOrThrow({
      where: { id: clusterId },
      include: { requests: { select: { id: true, status: true } } },
    });

    if (cluster.operationId) {
      throw new AppError(
        409,
        "CLUSTER_ALREADY_PLANNED",
        "This demand cluster already has a linked rescue operation.",
      );
    }

    await tx.area.findUniqueOrThrow({ where: { id: data.areaId } });

    const suggested = suggestedOperationPriority(cluster.priorityScore);
    if (data.priority !== suggested && !data.overrideReason?.trim()) {
      throw new AppError(
        422,
        "OVERRIDE_REASON_REQUIRED",
        `Explain why priority was changed from suggested ${suggested} to ${data.priority}.`,
      );
    }

    const operation = await tx.rescueOperation.create({
      data: {
        operationCode: newCode("OP"),
        title: data.title,
        description: data.description,
        areaId: data.areaId,
        priority: data.priority,
        status: data.rescueTeamId ? "ACTIVE" : "PLANNED",
        createdById: actor.id,
      },
    });

    if (data.rescueTeamId) {
      await ensureTeamAssignment(tx, actor, operation.id, data.rescueTeamId);
    }

    for (const item of data.requests) {
      const resource = await tx.resource.findUniqueOrThrow({
        where: { id: item.resourceId },
      });
      if (!resource.isActive) {
        throw new AppError(
          409,
          "RESOURCE_INACTIVE",
          `Resource ${resource.name} is inactive.`,
        );
      }
      const requestedQty = parseStockQuantity(item.quantity, resource.unit);
      await tx.resourceRequest.create({
        data: {
          operationId: operation.id,
          resourceId: resource.id,
          requestedQty,
          notes: item.notes || `Demand cluster ${cluster.clusterCode}`,
          requestedById: actor.id,
        },
      });
    }

    const updatedCluster = await tx.rescueCluster.update({
      where: { id: cluster.id },
      data: {
        areaId: data.areaId,
        operationId: operation.id,
        status: data.rescueTeamId ? "DISPATCHED" : "PLANNING",
        notes: data.statusNote,
      },
    });

    const nextReqStatus: CitizenRequestStatus = data.rescueTeamId
      ? "TEAM_ASSIGNED"
      : "CLUSTERED";
    const reqIds = cluster.requests.filter((r) => r.status === "SUBMITTED" || r.status === "CLUSTERED").map((r) => r.id);
    if (reqIds.length > 0) {
      await tx.citizenRescueRequest.updateMany({
        where: { id: { in: reqIds } },
        data: {
          areaId: data.areaId,
          assignedOperationId: operation.id,
          status: nextReqStatus,
          statusNotes: data.statusNote,
        },
      });
      await tx.citizenRequestEvent.createMany({
        data: reqIds.map((requestId) => ({
          requestId,
          status: nextReqStatus,
          note: `${operation.operationCode}: ${data.statusNote}`,
          actorId: actor.id,
        })),
      });
    }

    await audit(
      tx,
      actor,
      "CLUSTER_DEPLOYMENT_PLANNED",
      "RescueCluster",
      cluster.id,
      {
        operationId: operation.id,
        operationCode: operation.operationCode,
        suggestedPriority: suggested,
        chosenPriority: data.priority,
        overrideReason: data.overrideReason ?? null,
        rescueTeamId: data.rescueTeamId ?? null,
        resourceRequestCount: data.requests.length,
        affectedRequests: reqIds.length,
      },
    );

    return { operation, cluster: updatedCluster };
  });
}

export async function updateCitizenRequestStatus(
  actor: Actor,
  rawRequestId: string,
  input: unknown,
) {
  assertRole(actor.role, "AUTHORITY", "GROUND_OFFICER");
  const requestId = inventoryId.parse(rawRequestId);
  const { status, note, expectedStatus } = citizenRequestStatusUpdateSchema.parse(input);

  return lockedWrite(actor, actor.role, async (tx) => {
    const existing = await tx.citizenRescueRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: { assignedOperation: { select: { teams: { where: { isActive: true }, take: 1, select: { id: true } } } } },
    });

    if (actor.role === "GROUND_OFFICER") {
      if (!existing.areaId) {
        throw new AppError(
          403,
          "AREA_FORBIDDEN",
          "This request is not assigned to your operational area.",
        );
      }
      const assignment = await tx.fieldAssignment.findUnique({
        where: {
          officerId_areaId: { officerId: actor.id, areaId: existing.areaId },
        },
      });
      if (!assignment) {
        throw new AppError(
          403,
          "AREA_FORBIDDEN",
          "This area is not assigned to you.",
        );
      }
    }

    if ((expectedStatus && expectedStatus !== existing.status) ||
        !nextRescueStatuses(existing.status).includes(status)) {
      throw new AppError(409, "STATUS_CONFLICT", `Current status is ${existing.status}. Review the latest request before updating.`);
    }

    if (status === "TEAM_ASSIGNED" && !existing.assignedOperation?.teams.length) {
      throw new AppError(409, "TEAM_REQUIRED", "Assign an active team to the operation first.");
    }

    const updated = await tx.citizenRescueRequest.update({
      where: { id: requestId },
      data: { status, statusNotes: note },
      omit: { submissionId: true, submissionHash: true },
    });

    await tx.citizenRequestEvent.create({
      data: {
        requestId,
        status,
        note,
        actorId: actor.id,
      },
    });

    if (existing.clusterId) {
      const remainingOpen = await tx.citizenRescueRequest.count({
        where: {
          clusterId: existing.clusterId,
          status: { in: ACTIVE_REQUEST_STATUSES },
        },
      });
      if (remainingOpen === 0) {
        await tx.rescueCluster.update({
          where: { id: existing.clusterId },
          data: { status: "RESOLVED" },
        });
      }
    }

    await audit(
      tx,
      actor,
      "CITIZEN_RESCUE_STATUS_UPDATED",
      "CitizenRescueRequest",
      requestId,
      {
        trackingCode: existing.trackingCode,
        fromStatus: existing.status,
        toStatus: status,
        note,
      },
    );

    return updated;
  });
}
