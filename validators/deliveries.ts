import { z } from "zod";
import { inventoryId, quantityInput, stockReason } from "./inventory";
import { paginationSchema } from "./users";

export const dispatchStatuses = [
  "PREPARING",
  "IN_TRANSIT",
  "PARTIALLY_VERIFIED",
  "VERIFIED",
  "DISCREPANCY_REPORTED",
  "CANCELLED",
] as const;
export const discrepancyTypes = [
  "SHORTAGE",
  "EXCESS",
  "DAMAGED",
  "WRONG_RESOURCE",
  "OTHER",
] as const;
export const discrepancyStatuses = [
  "OPEN",
  "UNDER_REVIEW",
  "RESOLVED",
  "ESCALATED",
] as const;
export const resolutionActions = [
  "FOLLOW_UP_RECEIVED",
  "RECOVERY_VERIFIED",
  "DAMAGE_QUARANTINED",
  "EXCESS_QUARANTINED",
  "ISSUE_DOCUMENTED",
] as const;
const notes = z.string().trim().max(1500);
const unique = (ids: string[]) => new Set(ids).size === ids.length;
export const dispatchCreate = z.strictObject({
  allocationId: inventoryId,
  destinationAreaId: inventoryId,
  rescueTeamId: inventoryId.optional(),
  coordinationNotes: notes.default(""),
  items: z
    .array(
      z.strictObject({
        allocationItemId: inventoryId,
        quantity: quantityInput,
      }),
    )
    .min(1)
    .max(20)
    .refine(
      (rows) => unique(rows.map((row) => row.allocationItemId)),
      "Choose each allocation item once.",
    ),
});
export const dispatchSend = z.strictObject({ handoverNotes: stockReason });
export const dispatchCancel = z.strictObject({ reason: stockReason });
export const verificationCreate = z.strictObject({
  observedAt: z.iso.datetime({ offset: true }),
  expectedVersion: z.number().int().nonnegative().optional(),
  remarks: notes.default(""),
  evidenceIds: z
    .array(inventoryId)
    .max(5)
    .refine(unique, "Attach each photo once.")
    .default([]),
  items: z
    .array(
      z
        .strictObject({
          dispatchItemId: inventoryId,
          receivedQty: quantityInput,
          damagedQty: quantityInput.default("0"),
          confirmExcess: z.boolean().default(false),
          remarks: notes.default(""),
          issueType: z.enum(["WRONG_RESOURCE", "OTHER"]).optional(),
        })
        .refine(
          (row) => !row.issueType || row.remarks.length >= 8,
          "Describe the reported issue.",
        ),
    )
    .min(1)
    .max(20)
    .refine(
      (rows) => unique(rows.map((row) => row.dispatchItemId)),
      "Verify each dispatch line once.",
    ),
});
export const reviewDiscrepancy = z.strictObject({
  notes: stockReason,
  escalate: z.boolean().default(false),
});
export const requestReverification = z.strictObject({ notes: stockReason });
export const resolveDiscrepancy = z.strictObject({
  notes: stockReason,
  action: z.enum(resolutionActions),
});
const filters = paginationSchema.omit({ role: true }).extend({
  areaId: inventoryId.optional(),
  operationId: inventoryId.optional(),
  rescueTeamId: inventoryId.optional(),
  resourceId: inventoryId.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const correctRange = (value: { from?: string; to?: string }) =>
  !value.from || !value.to || value.from <= value.to;
const rangeError = {
  path: ["to"],
  message: "Choose an end date on or after the start date.",
};
export const dispatchQuery = filters
  .extend({ status: z.enum(dispatchStatuses).optional() })
  .refine(correctRange, rangeError);
export const discrepancyQuery = filters
  .extend({
    status: z.enum(discrepancyStatuses).optional(),
    type: z.enum(discrepancyTypes).optional(),
  })
  .refine(correctRange, rangeError);
export const deliveryPage = paginationSchema.omit({ role: true, search: true });
