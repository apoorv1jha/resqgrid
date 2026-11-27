import { z } from "zod";
import { units } from "@/lib/inventory-quantity";
import { recordIdSchema, paginationSchema } from "./users";

export const transactionTypes = [
  "STOCK_IN",
  "STOCK_ADJUSTMENT_IN",
  "STOCK_ADJUSTMENT_OUT",
  "MARK_MAINTENANCE",
  "RESTORE_FROM_MAINTENANCE",
  "MARK_UNUSABLE",
  "RESERVE",
  "RELEASE",
  "DISPATCH",
  "RECEIVE_DELIVERY",
  "REPORT_SHORTAGE",
  "QUARANTINE_DELIVERY",
] as const;

const name = z.string().trim().min(2).max(100);
const description = z.string().trim().max(1000);
export const inventoryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z0-9][A-Z0-9_-]{1,39}$/,
    "Use 2–40 letters, digits, hyphens or underscores.",
  );
export const inventoryId = recordIdSchema;

const categoryFields = z.strictObject({
  name,
  description,
  isActive: z.boolean(),
});
const resourceFields = categoryFields.extend({
  sku: inventoryCode,
  categoryId: inventoryId,
  unit: z.enum(units),
  isConsumable: z.boolean(),
  requiresExpiryTracking: z.boolean(),
});
const locationFields = z.strictObject({
  name,
  code: inventoryCode,
  address: z.string().trim().min(2).max(250),
  district: name,
  state: name,
  areaId: inventoryId.nullable(),
  isActive: z.boolean(),
});

export const categorySchema = categoryFields.extend({
  description: description.default(""),
  isActive: z.boolean().default(true),
});
export const resourceSchema = resourceFields.extend({
  description: description.default(""),
  isActive: z.boolean().default(true),
  isConsumable: z.boolean().default(false),
  requiresExpiryTracking: z.boolean().default(false),
});
export const locationSchema = locationFields.extend({
  areaId: inventoryId.nullable().default(null),
  isActive: z.boolean().default(true),
});

export const categoryPatch = categoryFields
  .partial()
  .refine(hasChanges, "Provide at least one change.");
export const resourcePatch = resourceFields
  .partial()
  .refine(hasChanges, "Provide at least one change.");
export const locationPatch = locationFields
  .partial()
  .refine(hasChanges, "Provide at least one change.");

function hasChanges(value: object) {
  return Object.keys(value).length > 0;
}

const list = paginationSchema.omit({ role: true }).extend({
  active: z.enum(["true", "false"]).optional(),
});
export const categoryQuery = list;
export const resourceQuery = list.extend({
  categoryId: inventoryId.optional(),
});
export const locationQuery = list.extend({
  district: name.optional(),
  state: name.optional(),
});
export const stockQuery = list.omit({ active: true }).extend({
  resourceId: inventoryId.optional(),
  locationId: inventoryId.optional(),
  categoryId: inventoryId.optional(),
  low: z.enum(["true"]).optional(),
});
export const transactionQuery = list.omit({ active: true }).extend({
  resourceId: inventoryId.optional(),
  locationId: inventoryId.optional(),
  transactionType: z.enum(transactionTypes).optional(),
});

export const stockReason = z
  .string()
  .trim()
  .min(8, "Enter a reason of at least 8 characters.")
  .max(500);
export const quantityInput = z
  .union([z.string().trim(), z.number().transform(String)])
  .pipe(
    z
      .string()
      .regex(
        /^(?:0|[1-9]\d{0,9})(?:\.\d{1,3})?$/,
        "Enter a quantity with up to 3 decimal places.",
      ),
  )
  .transform((value) => value.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1"));
const baseMutation = z.strictObject({
  resourceId: inventoryId,
  locationId: inventoryId,
  quantity: quantityInput,
  referenceType: z.string().trim().min(1).max(60).optional(),
  referenceId: z.string().trim().min(1).max(100).optional(),
});
const referencePair = (value: z.infer<typeof baseMutation>) =>
  Boolean(value.referenceType) === Boolean(value.referenceId);
const referenceError = {
  path: ["referenceId"],
  message: "Provide both reference type and reference ID.",
};

export const stockInSchema = baseMutation
  .extend({
    reason: stockReason.optional(),
    batchId: inventoryId.optional(),
    batchNumber: inventoryCode.optional(),
    expiryDate: z.iso.date().optional(),
  })
  .refine(referencePair, referenceError)
  .refine(
    (value) =>
      !(value.batchId && value.batchNumber) &&
      (!value.expiryDate || Boolean(value.batchNumber)),
    {
      path: ["batchNumber"],
      message:
        "Choose an existing batch or enter a batch number and optional expiry date.",
    },
  );
export const adjustmentSchema = baseMutation
  .extend({
    reason: stockReason,
    batchId: inventoryId.optional(),
    transactionType: z.enum(["STOCK_ADJUSTMENT_IN", "STOCK_ADJUSTMENT_OUT"]),
  })
  .refine(referencePair, referenceError);
const maintenanceFields = {
  reason: stockReason,
  batchId: inventoryId.optional(),
};
export const maintenanceSchema = z
  .discriminatedUnion("transactionType", [
    baseMutation.extend({
      ...maintenanceFields,
      transactionType: z.enum(["MARK_MAINTENANCE", "RESTORE_FROM_MAINTENANCE"]),
    }),
    baseMutation.extend({
      ...maintenanceFields,
      transactionType: z.literal("MARK_UNUSABLE"),
      disposition: z.enum(["DAMAGED", "EXPIRED"]),
      source: z.enum(["AVAILABLE", "MAINTENANCE"]),
    }),
  ])
  .refine(referencePair, referenceError);

export const idempotencySchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/, "Provide a valid Idempotency-Key header.");
