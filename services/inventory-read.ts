import "server-only";
import type { InventoryTransaction, Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import {
  discreteUnits,
  divisibleUnits,
  lowStockUnits,
  quantityScale,
} from "@/lib/inventory-quantity";
import { assertRole } from "@/lib/policy";
import { prisma } from "@/lib/prisma";
import {
  categoryQuery,
  inventoryId,
  locationQuery,
  resourceQuery,
  stockQuery,
  transactionQuery,
} from "@/validators/inventory";
import type { Actor } from "./users";

export function utcToday() {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return today;
}

const contains = (search: string) => ({
  contains: search,
  mode: "insensitive" as const,
});
const equals = (value: string) => ({
  equals: value,
  mode: "insensitive" as const,
});
const byName = [{ name: "asc" }, { id: "asc" }] as const;
const recent = [{ createdAt: "desc" }, { id: "desc" }] as const;
const resourceInfo = {
  id: true,
  name: true,
  sku: true,
  unit: true,
  isActive: true,
  category: { select: { id: true, name: true } },
} as const;
const locationInfo = {
  id: true,
  name: true,
  code: true,
  district: true,
  state: true,
  isActive: true,
} as const;
const stockInclude = {
  resource: { select: resourceInfo },
  location: { select: locationInfo },
  batch: { select: { id: true, batchNumber: true, expiryDate: true } },
} satisfies Prisma.InventoryStockInclude;
const transactionInclude = {
  resource: { select: resourceInfo },
  location: { select: locationInfo },
  batch: { select: { id: true, batchNumber: true } },
  performedBy: { select: { name: true } },
} satisfies Prisma.InventoryTransactionInclude;

export function publicTransaction<T extends InventoryTransaction>(
  transaction: T,
) {
  const result: Omit<T, "requestHash"> & { requestHash?: string } = {
    ...transaction,
  };
  delete result.requestHash;
  return result as Omit<T, "requestHash">;
}

export async function pageOf<T>(
  { page, pageSize }: { page: number; pageSize: number },
  list: (offset: { skip: number; take: number }) => Promise<T[]>,
  count: () => Promise<number>,
) {
  const [data, total] = await Promise.all([
    list({ skip: (page - 1) * pageSize, take: pageSize }),
    count(),
  ]);
  return {
    data,
    meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

function locationScope(actor: Actor): Prisma.InventoryLocationWhereInput {
  if (actor.role === "ADMIN") return {};
  if (actor.role === "AUTHORITY") return { isActive: true };
  return {
    isActive: true,
    area: { is: { assignments: { some: { officerId: actor.id } } } },
  };
}

function resourceScope(actor: Actor): Prisma.ResourceWhereInput {
  if (actor.role === "ADMIN") return {};
  return {
    isActive: true,
    ...(actor.role === "GROUND_OFFICER"
      ? { stocks: { some: { location: locationScope(actor) } } }
      : {}),
  };
}

function categoryScope(actor: Actor): Prisma.ResourceCategoryWhereInput {
  if (actor.role === "ADMIN") return {};
  return { resources: { some: resourceScope(actor) } };
}

export async function listCategories(actor: Actor, input: unknown) {
  const query = categoryQuery.parse(input);
  const where: Prisma.ResourceCategoryWhereInput = {
    ...categoryScope(actor),
    ...(query.search ? { name: contains(query.search) } : {}),
    ...(query.active ? { isActive: query.active === "true" } : {}),
  };
  return pageOf(
    query,
    (offset) =>
      prisma.resourceCategory.findMany({
        where,
        orderBy: [...byName],
        ...offset,
      }),
    () => prisma.resourceCategory.count({ where }),
  );
}

export async function listResources(actor: Actor, input: unknown) {
  const query = resourceQuery.parse(input);
  const where: Prisma.ResourceWhereInput = {
    AND: [
      resourceScope(actor),
      {
        ...(query.search
          ? {
              OR: [
                { name: contains(query.search) },
                { sku: contains(query.search) },
              ],
            }
          : {}),
        categoryId: query.categoryId,
        isActive:
          query.active === undefined ? undefined : query.active === "true",
      },
    ],
  };
  return pageOf(
    query,
    (offset) =>
      prisma.resource.findMany({
        where,
        include: { category: true },
        orderBy: [...byName],
        ...offset,
      }),
    () => prisma.resource.count({ where }),
  );
}

export async function getResource(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const resource = await prisma.resource.findFirst({
    where: { ...resourceScope(actor), id },
    include: { category: true },
  });
  if (!resource) throw new AppError(404, "NOT_FOUND", "Resource not found.");
  return resource;
}

export async function listLocations(actor: Actor, input: unknown) {
  const query = locationQuery.parse(input);
  const where: Prisma.InventoryLocationWhereInput = {
    AND: [
      locationScope(actor),
      {
        ...(query.search
          ? {
              OR: [
                { name: contains(query.search) },
                { code: contains(query.search) },
              ],
            }
          : {}),
        ...(query.district ? { district: equals(query.district) } : {}),
        ...(query.state ? { state: equals(query.state) } : {}),
        isActive:
          query.active === undefined ? undefined : query.active === "true",
      },
    ],
  };
  return pageOf(
    query,
    (offset) =>
      prisma.inventoryLocation.findMany({
        where,
        include: { area: true },
        orderBy: [...byName],
        ...offset,
      }),
    () => prisma.inventoryLocation.count({ where }),
  );
}

export async function getLocation(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const location = await prisma.inventoryLocation.findFirst({
    where: { ...locationScope(actor), id },
    include: { area: true },
  });
  if (!location)
    throw new AppError(404, "NOT_FOUND", "Inventory location not found.");
  return location;
}

function expiredStock(today: Date): Prisma.InventoryStockWhereInput {
  return { batch: { is: { expiryDate: { not: null, lt: today } } } };
}

function stockView(
  stock: Prisma.InventoryStockGetPayload<{ include: typeof stockInclude }>,
  today: Date,
  admin: boolean,
) {
  const expired = Boolean(
    stock.batch?.expiryDate && stock.batch.expiryDate < today,
  );
  const active = stock.resource.isActive && stock.location.isActive;
  const usableQty = active && !expired ? stock.availableQty : 0;
  return {
    id: stock.id,
    resource: stock.resource,
    location: stock.location,
    batch: stock.batch,
    unit: stock.resource.unit,
    usableQty,
    reservedQty: stock.reservedQty,
    maintenanceQty: expired ? 0 : stock.maintenanceQty,
    unusableQty:
      stock.unusableQty +
      (expired ? stock.availableQty + stock.maintenanceQty : 0),
    expired,
    lowStock:
      active && usableQty <= lowStockUnits * quantityScale(stock.resource.unit),
    ...(admin
      ? {
          recordedAvailableQty: stock.availableQty,
          inTransitQty: stock.inTransitQty,
          deliveredQty: stock.deliveredQty,
          unresolvedQty: stock.unresolvedQty ?? 0,
          quarantinedQty: stock.quarantinedQty ?? 0,
          recordedMaintenanceQty: stock.maintenanceQty,
        }
      : {}),
  };
}

export async function listStock(actor: Actor, input: unknown) {
  const query = stockQuery.parse(input);
  const today = utcToday();
  const where: Prisma.InventoryStockWhereInput = {
    resourceId: query.resourceId,
    locationId: query.locationId,
    location: {
      ...locationScope(actor),
      ...(query.low ? { isActive: true } : {}),
    },
    resource: {
      categoryId: query.categoryId,
      ...(actor.role !== "ADMIN" || query.low ? { isActive: true } : {}),
    },
    AND: [
      ...(query.search
        ? [
            {
              OR: [
                {
                  resource: {
                    OR: [
                      { name: contains(query.search) },
                      { sku: contains(query.search) },
                    ],
                  },
                },
                { batch: { is: { batchNumber: contains(query.search) } } },
              ],
            },
          ]
        : []),
      ...(query.low
        ? [
            {
              OR: [
                expiredStock(today),
                {
                  availableQty: { lte: lowStockUnits },
                  resource: { unit: { in: [...discreteUnits] } },
                },
                {
                  availableQty: { lte: lowStockUnits * 1000 },
                  resource: { unit: { in: [...divisibleUnits] } },
                },
              ],
            },
          ]
        : []),
    ],
  };
  return pageOf(
    query,
    async (offset) =>
      (
        await prisma.inventoryStock.findMany({
          where,
          include: stockInclude,
          orderBy: [
            { resource: { name: "asc" } },
            { location: { name: "asc" } },
            { id: "asc" },
          ],
          ...offset,
        })
      ).map((stock) => stockView(stock, today, actor.role === "ADMIN")),
    () => prisma.inventoryStock.count({ where }),
  );
}

export async function listTransactions(actor: Actor, input: unknown) {
  assertRole(actor.role, "ADMIN");
  const query = transactionQuery.parse(input);
  const where: Prisma.InventoryTransactionWhereInput = {
    resourceId: query.resourceId,
    locationId: query.locationId,
    transactionType: query.transactionType,
    ...(query.search
      ? {
          OR: [
            { resource: { name: contains(query.search) } },
            { resource: { sku: contains(query.search) } },
            { reason: contains(query.search) },
          ],
        }
      : {}),
  };
  return pageOf(
    query,
    async (offset) =>
      (
        await prisma.inventoryTransaction.findMany({
          where,
          include: transactionInclude,
          orderBy: [...recent],
          ...offset,
        })
      ).map(publicTransaction),
    () => prisma.inventoryTransaction.count({ where }),
  );
}

export async function getTransaction(actor: Actor, rawId: string) {
  assertRole(actor.role, "ADMIN");
  const id = inventoryId.parse(rawId);
  const transaction = await prisma.inventoryTransaction.findUnique({
    where: { id },
    include: transactionInclude,
  });
  if (!transaction)
    throw new AppError(404, "NOT_FOUND", "Inventory transaction not found.");
  return publicTransaction(transaction);
}

export async function inventoryOptions(actor: Actor) {
  const [categories, resources, locations] = await Promise.all([
    prisma.resourceCategory.findMany({
      where: categoryScope(actor),
      select: { id: true, name: true, isActive: true },
      orderBy: [...byName],
    }),
    prisma.resource.findMany({
      where: resourceScope(actor),
      select: {
        id: true,
        name: true,
        sku: true,
        unit: true,
        isActive: true,
        requiresExpiryTracking: true,
      },
      orderBy: [...byName],
    }),
    prisma.inventoryLocation.findMany({
      where: locationScope(actor),
      select: locationInfo,
      orderBy: [...byName],
    }),
  ]);
  return { categories, resources, locations };
}

export async function inventorySummary(actor: Actor) {
  const today = utcToday();
  const activeStocks: Prisma.InventoryStockWhereInput = {
    resource: { isActive: true },
    location: { ...locationScope(actor), isActive: true },
  };
  const [snapshot, transactions] = await Promise.all([
    prisma.$transaction(async (tx) => {
      const resources = await tx.resource.findMany({
        where: resourceScope(actor),
        select: resourceInfo,
        orderBy: [...byName],
      });
      const locations = await tx.inventoryLocation.findMany({
        where: locationScope(actor),
        select: locationInfo,
        orderBy: [...byName],
      });
      const totals = await tx.inventoryStock.groupBy({
        by: ["resourceId", "locationId"],
        where: activeStocks,
        _sum: {
          availableQty: true,
          reservedQty: true,
          maintenanceQty: true,
          unusableQty: true,
        },
      });
      const expired = await tx.inventoryStock.groupBy({
        by: ["resourceId", "locationId"],
        where: { ...activeStocks, ...expiredStock(today) },
        _sum: { availableQty: true, maintenanceQty: true },
      });
      return { resources, locations, totals, expired };
    }),
    actor.role === "ADMIN" ? listTransactions(actor, { pageSize: 5 }) : null,
  ]);
  const { resources, locations, totals, expired } = snapshot;

  const expiredAt = new Map(
    expired.map((row) => [`${row.resourceId}/${row.locationId}`, row._sum]),
  );
  const byResource = new Map(
    resources.map((resource) => [resource.id, resource]),
  );
  const byLocation = new Map(
    locations.map((location) => [location.id, location]),
  );
  const usableByResource = new Map<string, number>();
  type Totals = {
    usableQty: number;
    reservedQty: number;
    maintenanceQty: number;
    unusableQty: number;
  };
  type Distribution = Totals & {
    id: string;
    name: string;
    unit: (typeof resources)[number]["unit"];
  };
  const byUnit = new Map<string, Distribution>();
  const byCategory = new Map<string, Distribution>();
  const bySite = new Map<string, Distribution>();

  function accumulate(
    group: Map<string, Distribution>,
    id: string,
    name: string,
    unit: Distribution["unit"],
    quantities: Totals,
  ) {
    const key = `${id}/${unit}`;
    const current = group.get(key);
    group.set(key, {
      id,
      name,
      unit,
      usableQty: (current?.usableQty ?? 0) + quantities.usableQty,
      reservedQty: (current?.reservedQty ?? 0) + quantities.reservedQty,
      maintenanceQty:
        (current?.maintenanceQty ?? 0) + quantities.maintenanceQty,
      unusableQty: (current?.unusableQty ?? 0) + quantities.unusableQty,
    });
  }
  for (const row of totals) {
    const resource = byResource.get(row.resourceId);
    const location = byLocation.get(row.locationId);
    if (!resource?.isActive || !location?.isActive) continue;
    const expiredQty = expiredAt.get(`${row.resourceId}/${row.locationId}`);
    const quantities = {
      usableQty: Math.max(
        0,
        (row._sum.availableQty ?? 0) - (expiredQty?.availableQty ?? 0),
      ),
      reservedQty: row._sum.reservedQty ?? 0,
      maintenanceQty: Math.max(
        0,
        (row._sum.maintenanceQty ?? 0) - (expiredQty?.maintenanceQty ?? 0),
      ),
      unusableQty:
        (row._sum.unusableQty ?? 0) +
        (expiredQty?.availableQty ?? 0) +
        (expiredQty?.maintenanceQty ?? 0),
    };
    usableByResource.set(
      resource.id,
      (usableByResource.get(resource.id) ?? 0) + quantities.usableQty,
    );
    accumulate(byUnit, resource.unit, resource.unit, resource.unit, quantities);
    accumulate(
      byCategory,
      resource.category.id,
      resource.category.name,
      resource.unit,
      quantities,
    );
    accumulate(bySite, location.id, location.name, resource.unit, quantities);
  }
  const sorted = (group: Map<string, Distribution>) =>
    [...group.values()].sort(
      (a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit),
    );
  return {
    totalResources: resources.length,
    totalLocations: locations.length,
    lowStockResources: resources.filter(
      (r) =>
        r.isActive &&
        (usableByResource.get(r.id) ?? 0) <=
          lowStockUnits * quantityScale(r.unit),
    ).length,
    byUnit: sorted(byUnit),
    byCategory: sorted(byCategory),
    byLocation: sorted(bySite),
    recentTransactions: transactions?.data ?? [],
  };
}
