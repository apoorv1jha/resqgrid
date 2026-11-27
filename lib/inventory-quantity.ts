import type { ResourceUnit } from "@prisma/client";

export const divisibleUnits = ["LITER", "KG"] as const;
export const discreteUnits = ["PIECE", "BOX", "PACKET", "SET"] as const;
export const units = [...discreteUnits, ...divisibleUnits] as const;
export const maxStoredQuantity = 2_147_483_647;
export const lowStockUnits = 5;

export const unitLabels: Record<ResourceUnit, string> = {
  PIECE: "pieces",
  BOX: "boxes",
  PACKET: "packets",
  LITER: "liters",
  KG: "kg",
  SET: "sets",
};

export function quantityScale(unit: ResourceUnit) {
  return unit === "LITER" || unit === "KG" ? 1000 : 1;
}

export function formatQuantity(quantity: number, unit: ResourceUnit) {
  const scale = quantityScale(unit);
  const whole = Math.trunc(quantity / scale).toLocaleString("en-IN");
  const fraction = String(quantity % scale)
    .padStart(3, "0")
    .replace(/0+$/, "");
  return scale === 1000 && fraction ? `${whole}.${fraction}` : whole;
}
