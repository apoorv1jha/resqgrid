import { z } from "zod";
import { inventoryId, quantityInput } from "./inventory";
import { priorities } from "./operations";

export const citizenEmergencyCategories = [
  "TRAPPED_BY_FLOOD",
  "MEDICAL_EMERGENCY",
  "EVACUATION_NEEDED",
  "FOOD_WATER_SHORTAGE",
  "INFRASTRUCTURE_COLLAPSE",
  "MISSING_PERSONS",
] as const;

export const citizenUrgencyLevels = [
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
] as const;

export const waterAccessLevels = [
  "ROOFTOP_ONLY",
  "WAIST_DEEP",
  "ROAD_BLOCKED",
  "ACCESSIBLE_BY_BOAT",
  "UNKNOWN",
] as const;

export const citizenRequestStatuses = [
  "SUBMITTED",
  "CLUSTERED",
  "TEAM_ASSIGNED",
  "RESCUE_IN_PROGRESS",
  "RESCUED",
  "CLOSED",
] as const;

const text = z.string().trim();

export const citizenRescueSubmitSchema = z
  .strictObject({
    submissionId: z.uuid().optional(),
    reporterName: text.min(2, "Enter your full name.").max(100),
    reporterPhone: text
      .regex(/^[+\d][\d ()-]{6,20}$/, "Enter a valid contact phone number.")
      .max(25),
    latitude: z.coerce
      .number()
      .min(-90, "Latitude must be between -90 and 90.")
      .max(90, "Latitude must be between -90 and 90."),
    longitude: z.coerce
      .number()
      .min(-180, "Longitude must be between -180 and 180.")
      .max(180, "Longitude must be between -180 and 180."),
    district: text.min(2, "Enter the affected district or city.").max(80),
    addressLandmark: text
      .min(4, "Provide an address, ward, or nearest landmark.")
      .max(220),
    category: z.enum(citizenEmergencyCategories),
    urgency: z.enum(citizenUrgencyLevels),
    waterLevel: z.enum(waterAccessLevels).default("UNKNOWN"),
    peopleCount: z.coerce.number().int().min(1).max(500),
    vulnerableCount: z.coerce.number().int().min(0).max(500).default(0),
    medicalNeeds: text.max(250).default(""),
    description: text
      .min(10, "Describe the emergency situation (at least 10 characters).")
      .max(1200),
    needsBoat: z.boolean().default(false),
    needsMedical: z.boolean().default(false),
    needsFoodWater: z.boolean().default(false),
  })
  .refine((val) => val.vulnerableCount <= val.peopleCount, {
    path: ["vulnerableCount"],
    message: "Vulnerable count cannot exceed total people count.",
  });

export const trackingLookupSchema = z.object({
  code: text
    .toUpperCase()
    .regex(/^SOS-[A-Z0-9-]{4,24}$/, "Enter a valid tracking code (e.g. SOS-2026-XXXXXX)."),
});

export const reclusterDemandSchema = z.strictObject({
  radiusKm: z.coerce.number().min(0.3).max(15).default(1.5),
});

export const clusterPlanSchema = z.strictObject({
  title: text.min(4, "Enter an operation title.").max(120),
  description: text.min(8).max(1500),
  areaId: inventoryId,
  priority: z.enum(priorities),
  overrideReason: text.max(400).optional(),
  rescueTeamId: inventoryId.optional(),
  statusNote: text.min(4).max(400).default("Rescue operation planned and team mobilized."),
  requests: z
    .array(
      z.strictObject({
        resourceId: inventoryId,
        quantity: quantityInput,
        notes: text.max(400).default(""),
      }),
    )
    .max(10)
    .default([]),
});

export const citizenRequestStatusUpdateSchema = z.strictObject({
  expectedStatus: z.enum(citizenRequestStatuses).optional(),
  status: z.enum(citizenRequestStatuses),
  note: text.min(4, "Provide an operational status note.").max(400),
});
