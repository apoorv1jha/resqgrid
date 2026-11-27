import "server-only";
import type { InventoryStock, Prisma, ResourceUnit } from "@prisma/client";
import { createHash } from "node:crypto";
import type { z } from "zod";
import { AppError } from "@/lib/errors";
import { maxStoredQuantity, quantityScale } from "@/lib/inventory-quantity";
import { audit, lockedWrite } from "./locked-write";
import {
  adjustmentSchema,
  categoryPatch,
  categorySchema,
  idempotencySchema,
  inventoryId,
  locationPatch,
  locationSchema,
  maintenanceSchema,
  resourcePatch,
  resourceSchema,
  stockInSchema,
} from "@/validators/inventory";
import type { Actor } from "./users";
import { publicTransaction, utcToday } from "./inventory-read";

const emptyBalance = {
  availableQty: 0,
  reservedQty: 0,
  inTransitQty: 0,
  deliveredQty: 0,
  inUseQty: 0,
  maintenanceQty: 0,
  unusableQty: 0,
  lostQty: 0,
  unresolvedQty: 0,
  quarantinedQty: 0,
};
const heldStock: Prisma.InventoryStockWhereInput = {
  OR: [
    { availableQty: { gt: 0 } },
    { reservedQty: { gt: 0 } },
    { inTransitQty: { gt: 0 } },
    { deliveredQty: { gt: 0 } },
    { inUseQty: { gt: 0 } },
    { maintenanceQty: { gt: 0 } },
    { unresolvedQty: { gt: 0 } },
    { quarantinedQty: { gt: 0 } },
  ],
};

export async function createCategory(actor: Actor, input: unknown) {
  const data = categorySchema.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    const category = await tx.resourceCategory.create({
      data: { ...data, nameKey: data.name.toLowerCase() },
    });
    await audit(
      tx,
      actor,
      "CATEGORY_CREATED",
      "ResourceCategory",
      category.id,
      { isActive: category.isActive },
    );
    return category;
  });
}

export async function updateCategory(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const data = categoryPatch.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    const category = await tx.resourceCategory.update({
      where: { id },
      data: { ...data, nameKey: data.name?.toLowerCase() },
    });
    await audit(tx, actor, "CATEGORY_UPDATED", "ResourceCategory", id, {
      fields: Object.keys(data),
      isActive: category.isActive,
    });
    return category;
  });
}

async function checkCategory(tx: Prisma.TransactionClient, id: string) {
  const category = await tx.resourceCategory.findUnique({ where: { id } });
  if (!category) throw new AppError(404, "NOT_FOUND", "Category not found.");
  if (!category.isActive)
    throw new AppError(409, "CATEGORY_INACTIVE", "Choose an active category.");
}

export async function createResource(actor: Actor, input: unknown) {
  const data = resourceSchema.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    await checkCategory(tx, data.categoryId);
    const resource = await tx.resource.create({
      data,
      include: { category: true },
    });
    await audit(tx, actor, "RESOURCE_CREATED", "Resource", resource.id, {
      sku: resource.sku,
    });
    return resource;
  });
}

export async function updateResource(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const data = resourcePatch.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    const before = await tx.resource.findUniqueOrThrow({ where: { id } });
    if (data.categoryId && data.categoryId !== before.categoryId)
      await checkCategory(tx, data.categoryId);
    const trackingChanged =
      (data.unit !== undefined && data.unit !== before.unit) ||
      (data.requiresExpiryTracking !== undefined &&
        data.requiresExpiryTracking !== before.requiresExpiryTracking);
    if (
      trackingChanged &&
      (await tx.inventoryTransaction.findFirst({
        where: { resourceId: id },
        select: { id: true },
      }))
    ) {
      throw new AppError(
        409,
        "TRACKING_LOCKED",
        "Unit and expiry tracking are locked once the resource has stock history.",
      );
    }
    if (
      data.unit !== undefined &&
      data.unit !== before.unit &&
      (await tx.resourceRequest.findFirst({
        where: { resourceId: id },
        select: { id: true },
      }))
    ) {
      throw new AppError(
        409,
        "UNIT_LOCKED",
        "The unit is locked once a resource has been requested.",
      );
    }
    if (before.isActive && data.isActive === false) {
      await checkDeactivation(tx, { resourceId: id });
    }
    const resource = await tx.resource.update({
      where: { id },
      data,
      include: { category: true },
    });
    await audit(tx, actor, "RESOURCE_UPDATED", "Resource", id, {
      fields: Object.keys(data),
      isActive: resource.isActive,
    });
    return resource;
  });
}

async function checkArea(
  tx: Prisma.TransactionClient,
  areaId: string | null | undefined,
) {
  if (
    areaId &&
    !(await tx.area.findUnique({ where: { id: areaId }, select: { id: true } }))
  ) {
    throw new AppError(404, "NOT_FOUND", "Area not found.");
  }
}

async function checkDeactivation(
  tx: Prisma.TransactionClient,
  target: { locationId: string } | { resourceId: string },
) {
  if (
    await tx.inventoryStock.findFirst({
      where: { ...target, ...heldStock },
      select: { id: true },
    })
  ) {
    throw new AppError(
      409,
      "STOCK_STILL_HELD",
      "Resolve the remaining stock before deactivating this record.",
    );
  }
}

export async function createLocation(actor: Actor, input: unknown) {
  const data = locationSchema.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    await checkArea(tx, data.areaId);
    const location = await tx.inventoryLocation.create({
      data,
      include: { area: true },
    });
    await audit(
      tx,
      actor,
      "LOCATION_CREATED",
      "InventoryLocation",
      location.id,
      { areaId: location.areaId },
    );
    return location;
  });
}

export async function updateLocation(
  actor: Actor,
  rawId: string,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const data = locationPatch.parse(input);
  return lockedWrite(actor, "ADMIN", async (tx) => {
    const before = await tx.inventoryLocation.findUniqueOrThrow({
      where: { id },
    });
    await checkArea(tx, data.areaId);
    if (before.isActive && data.isActive === false) {
      await checkDeactivation(tx, { locationId: id });
    }
    const location = await tx.inventoryLocation.update({
      where: { id },
      data,
      include: { area: true },
    });
    await audit(tx, actor, "LOCATION_UPDATED", "InventoryLocation", id, {
      fields: Object.keys(data),
      areaId: location.areaId,
      isActive: location.isActive,
    });
    return location;
  });
}

type StockInput =
  | (z.infer<typeof stockInSchema> & { transactionType: "STOCK_IN" })
  | z.infer<typeof adjustmentSchema>
  | z.infer<typeof maintenanceSchema>;

export function receiveStock(actor: Actor, key: unknown, input: unknown) {
  return postStock(actor, key, {
    ...stockInSchema.parse(input),
    transactionType: "STOCK_IN",
  });
}

export function adjustStock(actor: Actor, key: unknown, input: unknown) {
  return postStock(actor, key, adjustmentSchema.parse(input));
}

export function maintainStock(actor: Actor, key: unknown, input: unknown) {
  return postStock(actor, key, maintenanceSchema.parse(input));
}

async function resolveBatch(
  tx: Prisma.TransactionClient,
  input: StockInput,
  requiresExpiry: boolean,
  today: Date,
) {
  const { resourceId, locationId } = input;
  if (input.batchId) {
    const batch = await tx.inventoryBatch.findFirst({
      where: { id: input.batchId, resourceId, locationId },
    });
    if (!batch)
      throw new AppError(
        404,
        "NOT_FOUND",
        "Batch not found for this resource and location.",
      );
    return batch;
  }
  if (input.transactionType === "STOCK_IN" && input.batchNumber) {
    const expiryDate = input.expiryDate ? new Date(input.expiryDate) : null;
    const batch = await tx.inventoryBatch.findUnique({
      where: {
        resourceId_locationId_batchNumber: {
          resourceId,
          locationId,
          batchNumber: input.batchNumber,
        },
      },
    });
    if (batch) {
      if (expiryDate && expiryDate.getTime() !== batch.expiryDate?.getTime()) {
        throw new AppError(
          409,
          "BATCH_EXPIRY_CONFLICT",
          "This batch number already has a different expiry date.",
        );
      }
      return batch;
    }
    if (requiresExpiry && !expiryDate) {
      throw new AppError(
        422,
        "EXPIRY_REQUIRED",
        "Enter the new batch’s expiry date.",
      );
    }
    if (expiryDate && expiryDate < today) {
      throw new AppError(
        409,
        "BATCH_EXPIRED",
        "Expired batches cannot receive stock.",
      );
    }
    return tx.inventoryBatch.create({
      data: {
        resourceId,
        locationId,
        batchNumber: input.batchNumber,
        expiryDate,
      },
    });
  }
  if (requiresExpiry)
    throw new AppError(
      422,
      "BATCH_REQUIRED",
      "Select or enter a batch for this resource.",
    );
  return null;
}

function applyMovement(
  before: typeof emptyBalance,
  input: StockInput,
  quantity: number,
  expired: boolean,
) {
  if (expired && input.transactionType !== "MARK_UNUSABLE") {
    throw new AppError(
      409,
      "BATCH_EXPIRED",
      "Record the expired batch as unusable.",
    );
  }
  const after = { ...before };
  switch (input.transactionType) {
    case "STOCK_IN":
    case "STOCK_ADJUSTMENT_IN":
      after.availableQty += quantity;
      break;
    case "STOCK_ADJUSTMENT_OUT":
      after.availableQty -= quantity;
      break;
    case "MARK_MAINTENANCE":
      after.availableQty -= quantity;
      after.maintenanceQty += quantity;
      break;
    case "RESTORE_FROM_MAINTENANCE":
      after.maintenanceQty -= quantity;
      after.availableQty += quantity;
      break;
    case "MARK_UNUSABLE":
      if (expired !== (input.disposition === "EXPIRED")) {
        throw new AppError(
          409,
          "INVALID_DISPOSITION",
          expired
            ? "Use the expired disposition for this batch."
            : "Only an expired batch can be marked expired.",
        );
      }
      if (input.source === "MAINTENANCE") after.maintenanceQty -= quantity;
      else after.availableQty -= quantity;
      after.unusableQty += quantity;
      break;
  }
  return after;
}

export function checkStockBalance(after: typeof emptyBalance) {
  if (Object.values(after).some((value) => value < 0)) {
    throw new AppError(
      409,
      "INSUFFICIENT_STOCK",
      "The selected stock balance is too low for this change.",
    );
  }
  if (
    Object.values(after).some((value) => value > maxStoredQuantity) ||
    after.availableQty + after.reservedQty > maxStoredQuantity
  ) {
    throw new AppError(
      422,
      "QUANTITY_LIMIT",
      "The resulting balance exceeds the supported quantity.",
    );
  }
}

export function stockBalance(stock: InventoryStock | null) {
  const snapshot = { ...emptyBalance };
  if (stock) {
    for (const key of Object.keys(snapshot) as (keyof typeof snapshot)[])
      snapshot[key] = stock[key] ?? 0;
  }
  return snapshot;
}

export async function recordStockMovement(
  tx: Prisma.TransactionClient,
  stock: InventoryStock | null,
  data: Prisma.InventoryTransactionUncheckedCreateInput,
  after: typeof emptyBalance,
) {
  checkStockBalance(after);
  const transaction = await tx.inventoryTransaction.create({ data });
  if (stock) {
    const updated = await tx.inventoryStock.updateMany({
      where: { id: stock.id, version: stock.version },
      data: { ...after, version: { increment: 1 } },
    });
    if (updated.count !== 1)
      throw new AppError(
        409,
        "STOCK_CHANGED",
        "Stock changed concurrently. Retry the request.",
      );
  } else {
    await tx.inventoryStock.create({
      data: {
        resourceId: data.resourceId,
        locationId: data.locationId,
        batchId: data.batchId,
        batchKey: data.batchId ?? "-",
        ...after,
        version: 1,
      },
    });
  }
  await audit(
    tx,
    { id: data.performedById },
    data.transactionType,
    "InventoryTransaction",
    transaction.id,
    {
      resourceId: data.resourceId,
      locationId: data.locationId,
      batchId: data.batchId ?? null,
      quantity: data.quantity,
      unit: data.unit,
      referenceId: data.referenceId ?? null,
    },
  );
  return transaction;
}

export function parseStockQuantity(
  value: string,
  unit: ResourceUnit,
  allowZero = false,
) {
  const scale = quantityScale(unit);
  const [whole, fraction] = value.split(".");
  if (fraction && scale === 1)
    throw new AppError(
      422,
      "INVALID_QUANTITY",
      "This unit requires a whole number.",
    );
  const quantity =
    Number(whole) * scale + Number(fraction?.padEnd(3, "0") ?? "0");
  if (quantity < (allowZero ? 0 : 1) || quantity > maxStoredQuantity) {
    throw new AppError(
      422,
      "INVALID_QUANTITY",
      "Enter a quantity within the supported range.",
    );
  }
  return quantity;
}

async function postStock(actor: Actor, rawKey: unknown, input: StockInput) {
  const idempotencyKey = idempotencySchema.parse(rawKey);
  const requestHash = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  const { resourceId, locationId, transactionType } = input;
  return lockedWrite(actor, "ADMIN", async (tx) => {
    const existing = await tx.inventoryTransaction.findUnique({
      where: {
        performedById_idempotencyKey: {
          performedById: actor.id,
          idempotencyKey,
        },
      },
    });
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This request key was already used for a different stock change.",
        );
      }
      return { transaction: publicTransaction(existing), replayed: true };
    }

    const resource = await tx.resource.findUnique({
      where: { id: resourceId },
    });
    const location = await tx.inventoryLocation.findUnique({
      where: { id: locationId },
    });
    if (!resource || !location)
      throw new AppError(404, "NOT_FOUND", "Resource or location not found.");
    if (!resource.isActive || !location.isActive) {
      throw new AppError(
        409,
        "INACTIVE_INVENTORY",
        "Choose an active resource and location.",
      );
    }
    const quantity = parseStockQuantity(input.quantity, resource.unit);

    const today = utcToday();
    const batch = await resolveBatch(
      tx,
      input,
      resource.requiresExpiryTracking,
      today,
    );
    const batchId = batch?.id ?? null;
    const identity = { resourceId, locationId, batchKey: batchId ?? "-" };
    const stock = await tx.inventoryStock.findUnique({
      where: { resourceId_locationId_batchKey: identity },
    });
    const before = stockBalance(stock);
    const expired = Boolean(batch?.expiryDate && batch.expiryDate < today);
    const after = applyMovement(before, input, quantity, expired);

    const transaction = await recordStockMovement(
      tx,
      stock,
      {
        resourceId,
        locationId,
        batchId,
        transactionType,
        quantity,
        unit: resource.unit,
        beforeState: before,
        afterState: after,
        reason: input.reason ?? "Stock received",
        disposition:
          transactionType === "MARK_UNUSABLE" ? input.disposition : null,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        idempotencyKey,
        requestHash,
        performedById: actor.id,
      },
      after,
    );
    return { transaction: publicTransaction(transaction), replayed: false };
  });
}
