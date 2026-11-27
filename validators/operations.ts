import { z } from "zod";
import {
  inventoryCode,
  inventoryId,
  quantityInput,
  stockReason,
} from "./inventory";
import { paginationSchema } from "./users";

export const organizationTypes = [
  "NDRF",
  "SDRF",
  "FIRE_SERVICE",
  "POLICE",
  "MEDICAL",
  "VOLUNTEER",
  "OTHER",
] as const;
export const teamStatuses = ["AVAILABLE", "ASSIGNED", "UNAVAILABLE"] as const;
export const priorities = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export const operationStatuses = [
  "PLANNED",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "CANCELLED",
] as const;
export const allocationStatuses = [
  "RESERVED",
  "PARTIALLY_RELEASED",
  "DISPATCHED",
  "CANCELLED",
  "RELEASED",
] as const;

const text = z.string().trim();
const notes = text.max(1500);
const optionalDetail = text.min(1).max(120).nullable();
const adminTeamStatus = z.enum(["AVAILABLE", "UNAVAILABLE"]);
const nonempty = (value: object) => Object.keys(value).length > 0;
const teamFields = z.strictObject({
  name: text.min(2).max(100),
  code: inventoryCode,
  organizationType: z.enum(organizationTypes),
  contactPerson: optionalDetail,
  contactPhone: text
    .regex(/^[+\d][\d ()-]{5,30}$/, "Enter a valid phone number.")
    .nullable(),
  baseLocation: optionalDetail,
  operationalStatus: adminTeamStatus,
  isActive: z.boolean(),
});
export const teamCreate = teamFields.partial({
  contactPerson: true,
  contactPhone: true,
  baseLocation: true,
  operationalStatus: true,
  isActive: true,
});
export const teamPatch = teamFields
  .partial()
  .refine(nonempty, "Provide at least one change.");
export const operationCreate = z.strictObject({
  operationCode: inventoryCode.optional(),
  title: text.min(3).max(120),
  description: text.min(8).max(1500),
  areaId: inventoryId,
  priority: z.enum(priorities),
});
export const operationPatch = z
  .strictObject({
    title: operationCreate.shape.title.optional(),
    description: operationCreate.shape.description.optional(),
    priority: operationCreate.shape.priority.optional(),
    status: z.enum(operationStatuses).optional(),
  })
  .refine(nonempty, "Provide at least one change.");
export const teamAssignment = z.strictObject({
  rescueTeamId: inventoryId,
  action: z.enum(["ASSIGN", "UNASSIGN"]).default("ASSIGN"),
});
export const requestCreate = z.strictObject({
  resourceId: inventoryId,
  requestedQty: quantityInput,
  notes: notes.default(""),
});
export const requestPatch = z
  .strictObject({
    requestedQty: quantityInput.optional(),
    notes: notes.optional(),
    status: z.literal("CANCELLED").optional(),
  })
  .refine(nonempty, "Provide at least one change.");

const optionalId = inventoryId.nullish();
export const allocationCreate = z.strictObject({
  operationId: inventoryId,
  rescueTeamId: inventoryId,
  coordinationNotes: notes.default(""),
  items: z
    .array(
      z.strictObject({
        resourceRequestId: optionalId,
        resourceId: inventoryId,
        inventoryLocationId: inventoryId,
        inventoryBatchId: optionalId,
        quantity: quantityInput,
      }),
    )
    .min(1)
    .max(20),
});
const itemQuantity = z.strictObject({
  itemId: inventoryId,
  quantity: quantityInput,
});
const uniqueItems = (items: z.infer<typeof itemQuantity>[]) =>
  new Set(items.map((i) => i.itemId)).size === items.length;
const itemList = z
  .array(itemQuantity)
  .min(1)
  .max(20)
  .refine(uniqueItems, "Include each allocation item once.");
export const allocationPatch = z
  .strictObject({
    items: itemList.optional(),
    coordinationNotes: notes.optional(),
    reason: stockReason.optional(),
  })
  .refine(
    (value) => value.items || value.coordinationNotes !== undefined,
    "Enter quantities or coordination notes.",
  )
  .refine((value) => !value.items || Boolean(value.reason), {
    path: ["reason"],
    message: "Enter a reason for quantity changes.",
  });
export const releaseSchema = z.strictObject({
  items: itemList,
  reason: stockReason,
});
export const cancelSchema = z.strictObject({ reason: stockReason });

export const teamQuery = paginationSchema.omit({ role: true }).extend({
  organizationType: z.enum(organizationTypes).optional(),
  status: z.enum(teamStatuses).optional(),
  active: z.enum(["true", "false"]).optional(),
});
export const operationsQuery = paginationSchema.omit({ role: true }).extend({
  areaId: inventoryId.optional(),
  status: z.enum(operationStatuses).optional(),
  priority: z.enum(priorities).optional(),
});
export const requestsQuery = paginationSchema.omit({
  role: true,
  search: true,
});
export const allocationQuery = paginationSchema
  .omit({ role: true })
  .extend({
    areaId: inventoryId.optional(),
    operationId: inventoryId.optional(),
    resourceId: inventoryId.optional(),
    rescueTeamId: inventoryId.optional(),
    status: z.enum(allocationStatuses).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "Choose an end date on or after the start date.",
  });
