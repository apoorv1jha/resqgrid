import { describe, expect, it } from "bun:test";
import {
  clusterRescueRequests,
  computePriorityScore,
  estimateClusterResources,
  haversineKm,
  type ClusterableRequest,
} from "@/lib/rescue/clustering";

const baseDate = new Date("2026-11-27T04:00:00.000Z");

function req(overrides: Partial<ClusterableRequest> = {}): ClusterableRequest {
  return {
    id: "req-1",
    latitude: 25.5941,
    longitude: 85.1376,
    district: "Patna",
    category: "TRAPPED_BY_FLOOD",
    urgency: "HIGH",
    waterLevel: "WAIST_DEEP",
    peopleCount: 4,
    vulnerableCount: 1,
    needsBoat: true,
    needsMedical: false,
    needsFoodWater: true,
    createdAt: baseDate,
    ...overrides,
  };
}

describe("spatial rescue clustering engine", () => {
  it("calculates accurate Haversine distance", () => {
    const d = haversineKm(
      { latitude: 25.5941, longitude: 85.1376 },
      { latitude: 25.6031, longitude: 85.1376 },
    );
    expect(d).toBeGreaterThan(0.95);
    expect(d).toBeLessThan(1.05);
  });

  it("clusters nearby requests within radius and separates distant ones", () => {
    const r1 = req({ id: "a", latitude: 25.5941, longitude: 85.1376, peopleCount: 5 });
    const r2 = req({ id: "b", latitude: 25.5991, longitude: 85.1401, peopleCount: 3 }); // ~0.61 km away
    const r3 = req({ id: "c", latitude: 25.645, longitude: 85.2, peopleCount: 2 }); // >8 km away

    const clusters = clusterRescueRequests([r1, r2, r3], 1.5, new Date("2026-11-27T06:00:00.000Z"));
    expect(clusters).toHaveLength(2);
    const merged = clusters.find((c) => c.requestCount === 2);
    expect(merged).toBeDefined();
    expect(merged!.totalPeople).toBe(8);
    expect(merged!.requests.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("scores critical rooftop vulnerable requests higher than low-urgency requests", () => {
    const critical = computePriorityScore(
      [
        req({
          urgency: "CRITICAL",
          waterLevel: "ROOFTOP_ONLY",
          peopleCount: 10,
          vulnerableCount: 4,
          createdAt: new Date("2026-11-27T00:00:00.000Z"),
        }),
      ],
      new Date("2026-11-27T06:00:00.000Z"),
    );
    const low = computePriorityScore(
      [
        req({
          urgency: "LOW",
          waterLevel: "UNKNOWN",
          peopleCount: 1,
          vulnerableCount: 0,
          needsBoat: false,
          createdAt: new Date("2026-11-27T05:50:00.000Z"),
        }),
      ],
      new Date("2026-11-27T06:00:00.000Z"),
    );
    expect(critical.total).toBeGreaterThan(low.total);
    expect(critical.total).toBeGreaterThan(75);
    expect(low.total).toBeLessThan(35);
  });

  it("estimates rescue boats, life jackets, medical kits, and food/water packs", () => {
    const rec = estimateClusterResources([
      req({ peopleCount: 9, vulnerableCount: 3, needsBoat: true, needsMedical: true }),
    ]);
    expect(rec.rescueBoats).toBe(2);
    expect(rec.lifeJackets).toBe(9);
    expect(rec.medicalKits).toBeGreaterThanOrEqual(1);
    expect(rec.foodWaterPacks).toBeGreaterThanOrEqual(14);
  });
});
