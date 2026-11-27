import "server-only";
import type { AllocationItem, AllocationStatus } from "@prisma/client";
import type { Tx } from "./delivery-transactions";

export function activeReservation(
  item: Pick<AllocationItem, "quantity" | "releasedQty" | "dispatchedQty">,
) {
  return item.quantity - item.releasedQty - (item.dispatchedQty ?? 0);
}

export function allocationStatus(
  items: Pick<AllocationItem, "quantity" | "releasedQty" | "dispatchedQty">[],
): AllocationStatus {
  if (!items.some((item) => activeReservation(item) > 0)) {
    return items.some((item) => (item.dispatchedQty ?? 0) > 0)
      ? "DISPATCHED"
      : "RELEASED";
  }
  return items.some((item) => item.releasedQty > 0)
    ? "PARTIALLY_RELEASED"
    : "RESERVED";
}

export async function preparedByItem(tx: Tx, itemIds: string[]) {
  if (!itemIds.length) return new Map<string, number>();
  const rows = await tx.dispatchItem.findMany({
    where: {
      allocationItemId: { in: itemIds },
      dispatch: { status: "PREPARING" },
    },
    select: { allocationItemId: true, expectedQty: true },
  });
  const prepared = new Map<string, number>();
  for (const row of rows)
    prepared.set(
      row.allocationItemId,
      (prepared.get(row.allocationItemId) ?? 0) + row.expectedQty,
    );
  return prepared;
}
