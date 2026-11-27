import type {
  CitizenEmergencyCategory,
  CitizenUrgencyLevel,
  WaterAccessLevel,
} from "@prisma/client";

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export type ClusterableRequest = GeoPoint & {
  id: string;
  district: string;
  category: CitizenEmergencyCategory;
  urgency: CitizenUrgencyLevel;
  waterLevel: WaterAccessLevel;
  peopleCount: number;
  vulnerableCount: number;
  needsBoat: boolean;
  needsMedical: boolean;
  needsFoodWater: boolean;
  createdAt: Date;
};

export type PriorityScoreBreakdown = {
  threatToLife: number;
  vulnerability: number;
  accessBarrier: number;
  headcountScale: number;
  waitingTime: number;
  total: number;
};

export type RecommendedResources = {
  rescueBoats: number;
  lifeJackets: number;
  medicalKits: number;
  foodWaterPacks: number;
};

export type ComputedCluster<T extends ClusterableRequest = ClusterableRequest> = {
  centroidLat: number;
  centroidLng: number;
  spreadKm: number;
  district: string;
  requestCount: number;
  totalPeople: number;
  vulnerableCount: number;
  criticalCount: number;
  dominantCategory: CitizenEmergencyCategory;
  priorityScore: number;
  scoreBreakdown: PriorityScoreBreakdown;
  recommendedResources: RecommendedResources;
  requests: T[];
};

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two WGS84 coordinates.
 */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const urgencyScoreWeight: Record<CitizenUrgencyLevel, number> = {
  CRITICAL: 35,
  HIGH: 24,
  MEDIUM: 13,
  LOW: 6,
};

/**
 * Transparent weighted priority model (0-100) per System Design §11:
 * threat to life, vulnerable population, blocked access, headcount scale, and waiting time.
 */
export function computePriorityScore(
  requests: readonly ClusterableRequest[],
  now = new Date(),
): PriorityScoreBreakdown {
  if (requests.length === 0) {
    return {
      threatToLife: 0,
      vulnerability: 0,
      accessBarrier: 0,
      headcountScale: 0,
      waitingTime: 0,
      total: 0,
    };
  }

  let maxUrgencyWeight = 0;
  let criticalCount = 0;
  let totalPeople = 0;
  let vulnerableCount = 0;
  let blockedScore = 0;
  let oldestMs = now.getTime();

  for (const r of requests) {
    maxUrgencyWeight = Math.max(maxUrgencyWeight, urgencyScoreWeight[r.urgency]);
    if (r.urgency === "CRITICAL") criticalCount += 1;
    totalPeople += r.peopleCount;
    vulnerableCount += r.vulnerableCount;
    if (
      r.waterLevel === "ROOFTOP_ONLY" ||
      r.category === "INFRASTRUCTURE_COLLAPSE"
    ) {
      blockedScore = Math.max(blockedScore, 15);
    } else if (
      r.waterLevel === "ROAD_BLOCKED" ||
      r.waterLevel === "WAIST_DEEP" ||
      r.needsBoat
    ) {
      blockedScore = Math.max(blockedScore, 11);
    } else if (r.waterLevel === "ACCESSIBLE_BY_BOAT") {
      blockedScore = Math.max(blockedScore, 7);
    }
    oldestMs = Math.min(oldestMs, r.createdAt.getTime());
  }

  const threatToLife = Math.min(
    35,
    maxUrgencyWeight + (criticalCount > 1 ? Math.min(5, criticalCount - 1) : 0),
  );
  const vulnerableRatio = totalPeople > 0 ? vulnerableCount / totalPeople : 0;
  const vulnerability = Math.min(
    20,
    Math.round(vulnerableCount * 3 + vulnerableRatio * 10),
  );
  const accessBarrier = Math.min(15, blockedScore);
  const headcountScale = Math.min(
    15,
    Math.round(Math.log2(Math.max(1, totalPeople) + 1) * 3.5),
  );
  const waitHours = Math.max(0, (now.getTime() - oldestMs) / 3_600_000);
  const waitingTime = Math.min(15, Math.round(waitHours * 1.5));

  const total = Math.min(
    100,
    threatToLife + vulnerability + accessBarrier + headcountScale + waitingTime,
  );

  return {
    threatToLife,
    vulnerability,
    accessBarrier,
    headcountScale,
    waitingTime,
    total,
  };
}

export function estimateClusterResources(
  requests: readonly ClusterableRequest[],
): RecommendedResources {
  let totalPeople = 0;
  let vulnerableCount = 0;
  let criticalCount = 0;
  let boatPeople = 0;
  let medicalNeedsCount = 0;
  let foodWaterPeople = 0;

  for (const r of requests) {
    totalPeople += r.peopleCount;
    vulnerableCount += r.vulnerableCount;
    if (r.urgency === "CRITICAL") criticalCount += 1;
    if (
      r.needsBoat ||
      r.waterLevel === "ROOFTOP_ONLY" ||
      r.waterLevel === "WAIST_DEEP" ||
      r.waterLevel === "ACCESSIBLE_BY_BOAT" ||
      r.category === "TRAPPED_BY_FLOOD"
    ) {
      boatPeople += r.peopleCount;
    }
    if (r.needsMedical || r.category === "MEDICAL_EMERGENCY") {
      medicalNeedsCount += Math.max(1, r.vulnerableCount || 1);
    }
    if (r.needsFoodWater || r.category === "FOOD_WATER_SHORTAGE") {
      foodWaterPeople += r.peopleCount;
    }
  }

  return {
    rescueBoats: boatPeople > 0 ? Math.max(1, Math.ceil(boatPeople / 6)) : 0,
    lifeJackets: boatPeople,
    medicalKits:
      medicalNeedsCount > 0 || vulnerableCount > 0 || criticalCount > 0
        ? Math.max(1, Math.ceil((medicalNeedsCount + vulnerableCount) / 3))
        : 0,
    foodWaterPacks: Math.max(foodWaterPeople, Math.ceil(totalPeople * 1.5)),
  };
}

function dominantValue<T extends string>(
  items: readonly T[],
  fallback: T,
): T {
  const counts = new Map<T, number>();
  for (const item of items) {
    if (!item) continue;
    counts.set(item, (counts.get(item) ?? 0) + 1);
  }
  let best = fallback;
  let bestCount = -1;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Deterministic spatial clustering (single-linkage / DBSCAN minPts=1) over Haversine radius.
 * Requests within `radiusKm` of any member in a component are merged into the same cluster,
 * then ranked descending by transparent priority score.
 */
export function clusterRescueRequests<T extends ClusterableRequest>(
  requests: readonly T[],
  radiusKm = 1.5,
  now = new Date(),
): ComputedCluster<T>[] {
  const sorted = [...requests].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
  const visited = new Set<string>();
  const clusters: ComputedCluster<T>[] = [];

  for (const seed of sorted) {
    if (visited.has(seed.id)) continue;
    const queue: T[] = [seed];
    const component: T[] = [];
    visited.add(seed.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);
      for (const candidate of sorted) {
        if (visited.has(candidate.id)) continue;
        if (haversineKm(current, candidate) <= radiusKm) {
          visited.add(candidate.id);
          queue.push(candidate);
        }
      }
    }

    const count = component.length;
    const centroidLat =
      component.reduce((sum, item) => sum + item.latitude, 0) / count;
    const centroidLng =
      component.reduce((sum, item) => sum + item.longitude, 0) / count;
    const centroid = { latitude: centroidLat, longitude: centroidLng };

    const maxSpread = component.reduce(
      (max, item) => Math.max(max, haversineKm(centroid, item)),
      0,
    );

    const scoreBreakdown = computePriorityScore(component, now);
    const recommendedResources = estimateClusterResources(component);

    clusters.push({
      centroidLat: Number(centroidLat.toFixed(6)),
      centroidLng: Number(centroidLng.toFixed(6)),
      spreadKm: Number(Math.max(0.25, maxSpread + 0.15).toFixed(2)),
      district: dominantValue(
        component.map((item) => item.district),
        component[0].district,
      ),
      requestCount: count,
      totalPeople: component.reduce((sum, item) => sum + item.peopleCount, 0),
      vulnerableCount: component.reduce(
        (sum, item) => sum + item.vulnerableCount,
        0,
      ),
      criticalCount: component.filter((item) => item.urgency === "CRITICAL")
        .length,
      dominantCategory: dominantValue(
        component.map((item) => item.category),
        component[0].category,
      ),
      priorityScore: scoreBreakdown.total,
      scoreBreakdown,
      recommendedResources,
      requests: component,
    });
  }

  return clusters.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      b.totalPeople - a.totalPeople ||
      b.requestCount - a.requestCount,
  );
}

export function suggestedOperationPriority(
  priorityScore: number,
): "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" {
  if (priorityScore >= 75) return "CRITICAL";
  if (priorityScore >= 50) return "HIGH";
  if (priorityScore >= 25) return "MEDIUM";
  return "LOW";
}
