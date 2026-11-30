import type { Prisma, PrismaClient } from "@prisma/client";
import { adminWriteLock } from "../write-lock";
import { newCode } from "../operation-code";
import { clusterRescueRequests, haversineKm } from "./clustering";

type Tx = Prisma.TransactionClient;

export async function matchAreaForPoint(
  tx: Tx,
  district: string,
  latitude: number,
  longitude: number,
) {
  const areas = await tx.area.findMany({
    select: { id: true, name: true, district: true, latitude: true, longitude: true },
  });
  const byDistrict = areas.find(
    (area) => area.district.toLowerCase() === district.toLowerCase(),
  );
  if (byDistrict) return byDistrict.id;

  let closest: { id: string; distance: number } | null = null;
  for (const area of areas) {
    if (area.latitude == null || area.longitude == null) continue;
    const distance = haversineKm(
      { latitude, longitude },
      { latitude: area.latitude, longitude: area.longitude },
    );
    if (distance <= 35 && (!closest || distance < closest.distance)) {
      closest = { id: area.id, distance };
    }
  }
  return closest?.id ?? null;
}

/**
 * Re-clusters all unassigned active citizen requests (`SUBMITTED` / `CLUSTERED` without an operation)
 * into clean `OPEN` `RescueCluster` records inside the current transaction.
 */
export async function recomputeOpenClusters(tx: Tx, radiusKm = 1.5) {
  const unlinkedRequests = await tx.citizenRescueRequest.findMany({
    where: {
      status: { in: ["SUBMITTED", "CLUSTERED"] },
      assignedOperationId: null,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  await tx.citizenRescueRequest.updateMany({
    where: {
      id: { in: unlinkedRequests.map((r) => r.id) },
    },
    data: { clusterId: null },
  });

  await tx.rescueCluster.deleteMany({
    where: {
      status: "OPEN",
      operationId: null,
    },
  });

  if (unlinkedRequests.length === 0) {
    return [];
  }

  const computed = clusterRescueRequests(unlinkedRequests, radiusKm);
  const created = [];

  for (const cluster of computed) {
    const areaId =
      cluster.requests.find((r) => r.areaId)?.areaId ??
      (await matchAreaForPoint(
        tx,
        cluster.district,
        cluster.centroidLat,
        cluster.centroidLng,
      ));

    const categoryLabel = cluster.dominantCategory
      .toLowerCase()
      .replaceAll("_", " ");
    const title = `${cluster.district} — ${cluster.requestCount} ${
      cluster.requestCount === 1 ? "request" : "requests"
    } (${categoryLabel})`;

    const record = await tx.rescueCluster.create({
      data: {
        clusterCode: newCode("CLU"),
        title,
        district: cluster.district,
        centroidLat: cluster.centroidLat,
        centroidLng: cluster.centroidLng,
        radiusKm,
        spreadKm: cluster.spreadKm,
        requestCount: cluster.requestCount,
        totalPeople: cluster.totalPeople,
        vulnerableCount: cluster.vulnerableCount,
        criticalCount: cluster.criticalCount,
        priorityScore: cluster.priorityScore,
        scoreBreakdown: cluster.scoreBreakdown as unknown as Prisma.InputJsonObject,
        dominantCategory: cluster.dominantCategory,
        recommendedResources:
          cluster.recommendedResources as unknown as Prisma.InputJsonObject,
        status: "OPEN",
        areaId,
      },
    });

    await tx.citizenRescueRequest.updateMany({
      where: { id: { in: cluster.requests.map((r) => r.id) } },
      data: { clusterId: record.id, status: "CLUSTERED" },
    });

    created.push(record);
  }

  return created;
}

export async function processPendingClusters(db: PrismaClient) {
  const where = { status: "SUBMITTED" as const, clusterId: null, assignedOperationId: null };
  if (!(await db.citizenRescueRequest.findFirst({ where, select: { id: true } }))) return;
  await db.$transaction(async (tx) => {
    const [worker] = await tx.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(19243, 1) AS acquired`;
    if (!worker.acquired) return;
    await tx.securityState.upsert({
      where: { id: adminWriteLock },
      create: { id: adminWriteLock, revision: 1 },
      update: { revision: { increment: 1 } },
    });
    if (await tx.citizenRescueRequest.findFirst({ where, select: { id: true } })) {
      await recomputeOpenClusters(tx);
    }
  }, { timeout: 120_000 });
}
