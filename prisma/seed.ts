import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import { z } from "zod";
import { clusterRescueRequests } from "../lib/rescue/clustering";
import { emailSchema, passwordSchema } from "../validators/users";
const prisma = new PrismaClient({ transactionOptions: { timeout: 30_000 } });
async function seed() {
  if (process.env.NODE_ENV === "production")
    throw new Error("Development seed is disabled in production.");
  const resetSeedCredentials = process.argv.includes(
    "--reset-seed-credentials",
  );
  const credentials = z
    .object({
      SEED_ADMIN_EMAIL: emailSchema,
      SEED_ADMIN_PASSWORD: passwordSchema,
      SEED_AUTHORITY_EMAIL: emailSchema,
      SEED_AUTHORITY_PASSWORD: passwordSchema,
      SEED_OFFICER_EMAIL: emailSchema,
      SEED_OFFICER_PASSWORD: passwordSchema,
    })
    .parse(process.env);
  const records = [
    {
      name: "Platform Administrator",
      email: credentials.SEED_ADMIN_EMAIL,
      password: credentials.SEED_ADMIN_PASSWORD,
      role: "ADMIN" as const,
    },
    {
      name: "Operations Authority",
      email: credentials.SEED_AUTHORITY_EMAIL,
      password: credentials.SEED_AUTHORITY_PASSWORD,
      role: "AUTHORITY" as const,
    },
    {
      name: "Field Officer",
      email: credentials.SEED_OFFICER_EMAIL,
      password: credentials.SEED_OFFICER_PASSWORD,
      role: "GROUND_OFFICER" as const,
    },
  ];
  if (
    new Set(records.map((r) => r.email)).size !== 3 ||
    new Set(records.map((r) => r.password)).size !== 3
  )
    throw new Error("Use distinct seed emails and passwords.");
  const hashes = await Promise.all(records.map((r) => hash(r.password, 12)));
  await prisma.$transaction(async (tx) => {
    const users = [];
    for (const [i, { password: _password, ...data }] of records.entries()) {
      void _password;
      users.push(
        await tx.user.upsert({
          where: { email: data.email },
          update: resetSeedCredentials ? { passwordHash: hashes[i] } : {},
          create: { ...data, passwordHash: hashes[i] },
        }),
      );
    }
    const area = await tx.area.upsert({
      where: {
        name_district_state: {
          name: "Development Sector A",
          district: "Demo district",
          state: "Demo state",
        },
      },
      update: {
        latitude: 25.6122,
        longitude: 85.1376,
      },
      create: {
        name: "Development Sector A",
        district: "Demo district",
        state: "Demo state",
        latitude: 25.6122,
        longitude: 85.1376,
      },
    });
    await tx.fieldAssignment.upsert({
      where: { officerId_areaId: { officerId: users[2].id, areaId: area.id } },
      update: {},
      create: {
        officerId: users[2].id,
        areaId: area.id,
        assignedById: users[0].id,
      },
    });
    await tx.securityState.upsert({
      where: { id: "user-administration" },
      update: {},
      create: { id: "user-administration" },
    });

    const existingSos = await tx.citizenRescueRequest.count();
    if (existingSos === 0) {
      const now = Date.now();
      const sampleRequests = [
        {
          trackingCode: "SOS-2026-PTN101",
          reporterName: "Sample Resident 01",
          reporterPhone: "+91 0000000000",
          latitude: 25.6135,
          longitude: 85.1382,
          district: "Patna",
          addressLandmark: "Gandhi Maidan East Gate, Ward 18",
          category: "TRAPPED_BY_FLOOD" as const,
          urgency: "CRITICAL" as const,
          waterLevel: "ROOFTOP_ONLY" as const,
          peopleCount: 7,
          vulnerableCount: 3,
          medicalNeeds: "2 elderly residents require hypertension medication",
          description: "DEMO ONLY: Water reached ground floor ceiling; 7 family members stranded on rooftop.",
          needsBoat: true,
          needsMedical: true,
          needsFoodWater: true,
          createdAt: new Date(now - 3.5 * 3600_000),
        },
        {
          trackingCode: "SOS-2026-PTN102",
          reporterName: "Sample Resident 02",
          reporterPhone: "+91 0000000000",
          latitude: 25.6152,
          longitude: 85.1404,
          district: "Patna",
          addressLandmark: "Kadamkuan Lane 3, Near Water Tank",
          category: "MEDICAL_EMERGENCY" as const,
          urgency: "CRITICAL" as const,
          waterLevel: "WAIST_DEEP" as const,
          peopleCount: 4,
          vulnerableCount: 2,
          medicalNeeds: "Post-operative patient needs urgent evacuation",
          description: "DEMO ONLY: Road submerged waist deep; ambulance cannot enter street.",
          needsBoat: true,
          needsMedical: true,
          needsFoodWater: false,
          createdAt: new Date(now - 2.8 * 3600_000),
        },
        {
          trackingCode: "SOS-2026-PTN103",
          reporterName: "Sample Resident 03",
          reporterPhone: "+91 0000000000",
          latitude: 25.611,
          longitude: 85.1355,
          district: "Patna",
          addressLandmark: "Bankipur Boys School Annex",
          category: "EVACUATION_NEEDED" as const,
          urgency: "HIGH" as const,
          waterLevel: "ROAD_BLOCKED" as const,
          peopleCount: 12,
          vulnerableCount: 4,
          medicalNeeds: "",
          description: "DEMO ONLY: 12 residents sheltering on second floor with no drinking water.",
          needsBoat: true,
          needsMedical: false,
          needsFoodWater: true,
          createdAt: new Date(now - 2.1 * 3600_000),
        },
        {
          trackingCode: "SOS-2026-PTN201",
          reporterName: "Sample Resident 04",
          reporterPhone: "+91 0000000000",
          latitude: 25.5965,
          longitude: 85.182,
          district: "Patna",
          addressLandmark: "Kankarbagh Colony Sector H",
          category: "TRAPPED_BY_FLOOD" as const,
          urgency: "HIGH" as const,
          waterLevel: "WAIST_DEEP" as const,
          peopleCount: 6,
          vulnerableCount: 2,
          medicalNeeds: "Infant formula needed",
          description: "DEMO ONLY: Power cut since midnight, water rising inside ground floor rooms.",
          needsBoat: true,
          needsMedical: false,
          needsFoodWater: true,
          createdAt: new Date(now - 1.9 * 3600_000),
        },
        {
          trackingCode: "SOS-2026-PTN202",
          reporterName: "Sample Resident 05",
          reporterPhone: "+91 0000000000",
          latitude: 25.5992,
          longitude: 85.1855,
          district: "Patna",
          addressLandmark: "Rajendra Nagar Terminal Road",
          category: "FOOD_WATER_SHORTAGE" as const,
          urgency: "MEDIUM" as const,
          waterLevel: "ACCESSIBLE_BY_BOAT" as const,
          peopleCount: 9,
          vulnerableCount: 1,
          medicalNeeds: "",
          description: "DEMO ONLY: Apartment block surrounded by floodwater; food and clean water exhausted.",
          needsBoat: false,
          needsMedical: false,
          needsFoodWater: true,
          createdAt: new Date(now - 1.4 * 3600_000),
        },
        {
          trackingCode: "SOS-2026-DNP301",
          reporterName: "Sample Resident 06",
          reporterPhone: "+91 0000000000",
          latitude: 25.636,
          longitude: 85.099,
          district: "Danapur",
          addressLandmark: "Digha Ghat Embankment Ward 4",
          category: "INFRASTRUCTURE_COLLAPSE" as const,
          urgency: "CRITICAL" as const,
          waterLevel: "ROOFTOP_ONLY" as const,
          peopleCount: 5,
          vulnerableCount: 2,
          medicalNeeds: "Minor leg injury from debris",
          description: "DEMO ONLY: Boundary wall collapsed due to current; family waiting on roof slab.",
          needsBoat: true,
          needsMedical: true,
          needsFoodWater: true,
          createdAt: new Date(now - 4.0 * 3600_000),
        },
      ];

      const createdRequests = [];
      for (const item of sampleRequests) {
        const rec = await tx.citizenRescueRequest.create({
          data: {
            ...item,
            status: "CLUSTERED",
            statusNotes: "Grouped into spatial triage cluster.",
            events: {
              create: {
                status: "SUBMITTED",
                note: `SOS logged from ${item.addressLandmark}, ${item.district}.`,
                createdAt: item.createdAt,
              },
            },
          },
        });
        createdRequests.push(rec);
      }

      const clusters = clusterRescueRequests(createdRequests, 1.5);
      for (const [idx, cluster] of clusters.entries()) {
        const cl = await tx.rescueCluster.create({
          data: {
            clusterCode: `CLU-DEMO-0${idx + 1}`,
            title: `${cluster.district} — ${cluster.requestCount} requests (${cluster.dominantCategory.toLowerCase().replaceAll("_", " ")})`,
            district: cluster.district,
            centroidLat: cluster.centroidLat,
            centroidLng: cluster.centroidLng,
            radiusKm: 1.5,
            spreadKm: cluster.spreadKm,
            requestCount: cluster.requestCount,
            totalPeople: cluster.totalPeople,
            vulnerableCount: cluster.vulnerableCount,
            criticalCount: cluster.criticalCount,
            priorityScore: cluster.priorityScore,
            scoreBreakdown: cluster.scoreBreakdown,
            dominantCategory: cluster.dominantCategory,
            recommendedResources: cluster.recommendedResources,
            status: "OPEN",
          },
        });
        await tx.citizenRescueRequest.updateMany({
          where: { id: { in: cluster.requests.map((r) => r.id) } },
          data: { clusterId: cl.id },
        });
      }
    }
  });
  console.log(
    `Development seed completed. ${resetSeedCredentials ? "Configured seed account passwords were updated." : "Existing accounts and passwords were not overwritten."} Public bulletins are not seeded; publish verified information separately.`,
  );
}
seed()
  .catch((error) => {
    console.error(
      error instanceof z.ZodError
        ? "Seed environment is incomplete or invalid."
        : error,
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
