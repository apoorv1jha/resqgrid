import "server-only";
import type {
  DeliveryVerificationStatus,
  DiscrepancyType,
  DispatchItem,
} from "@prisma/client";
import { AppError } from "@/lib/errors";
import { inventoryId } from "@/validators/inventory";
import { verificationCreate } from "@/validators/deliveries";
import { parseStockQuantity } from "./inventory-write";
import {
  assertDestination,
  canVerify,
  deliveryWrite,
  dispatchEvent,
  refreshedReceiptStatus,
  transferDeliveryStock,
  type Tx,
} from "./delivery-transactions";
import type { Actor } from "./users";

type Report = { type: DiscrepancyType; quantity: number };
const eventFor = {
  SHORTAGE: "SHORTAGE_REPORTED",
  DAMAGED: "DAMAGE_REPORTED",
  EXCESS: "EXCESS_REPORTED",
  WRONG_RESOURCE: "ISSUE_REPORTED",
  OTHER: "ISSUE_REPORTED",
} as const;

async function recordReports(
  tx: Tx,
  actor: Actor,
  line: DispatchItem,
  verificationId: string,
  reports: Report[],
  missingQty: number,
) {
  const shortage = await tx.deliveryDiscrepancy.findFirst({
    where: {
      dispatchItemId: line.id,
      discrepancyType: "SHORTAGE",
      status: { not: "RESOLVED" },
    },
  });
  if (shortage && shortage.remainingQty !== missingQty) {
    await tx.deliveryDiscrepancy.update({
      where: { id: shortage.id },
      data: { remainingQty: missingQty },
    });
  }
  for (const report of reports) {
    if (report.type === "SHORTAGE" && shortage) continue;
    const discrepancy = await tx.deliveryDiscrepancy.create({
      data: {
        dispatchId: line.dispatchId,
        dispatchItemId: line.id,
        verificationId,
        discrepancyType: report.type,
        reportedQty: report.quantity,
        remainingQty: report.quantity,
        reportedById: actor.id,
      },
    });
    await dispatchEvent(tx, actor, line.dispatchId, eventFor[report.type], {
      discrepancyId: discrepancy.id,
      verificationId,
      dispatchItemId: line.id,
      resourceId: line.resourceId,
      quantity: report.quantity,
    });
  }
}

export function verifyDelivery(
  actor: Actor,
  rawId: string,
  key: unknown,
  input: unknown,
) {
  const id = inventoryId.parse(rawId);
  const data = verificationCreate.parse(input);
  return deliveryWrite(
    actor,
    "GROUND_OFFICER",
    key,
    { action: "verify", id, data },
    async (tx, hash) => {
      const dispatch = await tx.dispatch.findUniqueOrThrow({
        where: { id },
        include: {
          items: { include: { resource: { select: { unit: true } } } },
        },
      });
      await assertDestination(tx, actor, dispatch.destinationAreaId);
      if (!dispatch.dispatchedAt || !canVerify(dispatch.status)) {
        throw new AppError(
          409,
          "VERIFICATION_INELIGIBLE",
          "Record a handover before verifying an open delivery.",
        );
      }
      if (
        data.expectedVersion !== undefined &&
        data.expectedVersion !== dispatch.version
      ) {
        throw new AppError(
          409,
          "DELIVERY_CHANGED",
          "This delivery changed since it was opened. Reload before verifying.",
        );
      }
      const observedAt = new Date(data.observedAt);
      if (
        observedAt < dispatch.dispatchedAt ||
        observedAt.getTime() > Date.now() + 5 * 60_000
      ) {
        throw new AppError(
          422,
          "OBSERVATION_TIME",
          "Use a delivery observation time between handover and the present.",
        );
      }
      const evidenceFilter = {
        id: { in: data.evidenceIds },
        dispatchId: id,
        uploadedById: actor.id,
        verificationId: null,
      };
      if (
        data.evidenceIds.length &&
        (await tx.deliveryEvidence.count({ where: evidenceFilter })) !==
          data.evidenceIds.length
      ) {
        throw new AppError(
          409,
          "EVIDENCE_UNAVAILABLE",
          "Attach unused photos you uploaded for this dispatch.",
        );
      }
      const lines = data.items.map((inputLine) => {
        const item = dispatch.items.find(
          (line) => line.id === inputLine.dispatchItemId,
        );
        if (!item)
          throw new AppError(404, "ITEM_NOT_FOUND", "Dispatch item not found.");
        const receivedQty = parseStockQuantity(
          inputLine.receivedQty,
          item.resource.unit,
          true,
        );
        const damagedQty = parseStockQuantity(
          inputLine.damagedQty,
          item.resource.unit,
          true,
        );
        if (damagedQty > receivedQty)
          throw new AppError(
            422,
            "DAMAGED_QUANTITY",
            "Damaged quantity cannot exceed physical receipt.",
          );
        const outstanding = item.expectedQty - item.verifiedReceivedQty;
        const creditedQty = Math.min(receivedQty, outstanding);
        const excessQty = receivedQty - creditedQty;
        const missingQty = outstanding - creditedQty;
        const transit = outstanding - item.unresolvedQty;
        if (outstanding === 0 && receivedQty === 0 && !inputLine.issueType) {
          throw new AppError(
            409,
            "ITEM_COMPLETE",
            "This dispatch line has already been fully verified.",
          );
        }
        if (excessQty && !inputLine.confirmExcess) {
          throw new AppError(
            409,
            "EXCESS_CONFIRMATION",
            "Confirm that the quantity above the outstanding amount was physically received.",
          );
        }
        if (
          !receivedQty &&
          transit === 0 &&
          !inputLine.issueType &&
          !inputLine.remarks &&
          !data.remarks &&
          !data.evidenceIds.length
        ) {
          throw new AppError(
            409,
            "NO_NEW_OBSERVATION",
            "Record a new receipt or add supporting observations.",
          );
        }
        const reservedDamage = Math.min(creditedQty, damagedQty);
        const reports: Report[] = [];
        if (missingQty)
          reports.push({ type: "SHORTAGE", quantity: missingQty });
        if (damagedQty) reports.push({ type: "DAMAGED", quantity: damagedQty });
        if (excessQty) reports.push({ type: "EXCESS", quantity: excessQty });
        if (inputLine.issueType)
          reports.push({
            type: inputLine.issueType,
            quantity: Math.max(missingQty, receivedQty),
          });
        return {
          item,
          receivedQty,
          damagedQty,
          creditedQty,
          missingQty,
          excessQty,
          transit,
          reservedDamage,
          reports,
          remarks: inputLine.remarks,
        };
      });
      const hasIssue = lines.some(
        (line) =>
          line.reports.some((report) => report.type !== "SHORTAGE") ||
          (line.missingQty > 0 && line.creditedQty === 0),
      );
      const quantities = new Map(
        lines.map((line) => [line.item.id, line.creditedQty]),
      );
      const partial = dispatch.items.some(
        (item) =>
          item.verifiedReceivedQty + (quantities.get(item.id) ?? 0) <
          item.expectedQty,
      );
      const status: DeliveryVerificationStatus = hasIssue
        ? "DISCREPANCY"
        : partial
          ? "PARTIAL"
          : "VERIFIED";
      const verification = await tx.deliveryVerification.create({
        data: {
          dispatchId: id,
          officerId: actor.id,
          areaId: dispatch.destinationAreaId,
          status,
          remarks: data.remarks,
          observedAt,
        },
      });
      if (data.evidenceIds.length) {
        const claimed = await tx.deliveryEvidence.updateMany({
          where: evidenceFilter,
          data: { verificationId: verification.id },
        });
        if (claimed.count !== data.evidenceIds.length)
          throw new AppError(
            409,
            "EVIDENCE_UNAVAILABLE",
            "One or more photos were already attached.",
          );
      }

      for (const line of lines) {
        const reason = `Field verification ${verification.id}`;
        const { item, reservedDamage } = line;
        // Account for follow-up receipts from the same line's unresolved stock first.
        const damagedFromShortage = Math.min(
          reservedDamage,
          item.unresolvedQty,
        );
        const good = line.creditedQty - reservedDamage;
        const goodFromShortage = Math.min(
          good,
          item.unresolvedQty - damagedFromShortage,
        );
        const damagedFromTransit = reservedDamage - damagedFromShortage;
        const goodFromTransit = good - goodFromShortage;
        await transferDeliveryStock(
          tx,
          actor,
          id,
          item,
          damagedFromShortage,
          "UNRESOLVED_SHORTAGE",
          "QUARANTINED",
          "QUARANTINE_DELIVERY",
          reason,
          hash,
        );
        await transferDeliveryStock(
          tx,
          actor,
          id,
          item,
          goodFromShortage,
          "UNRESOLVED_SHORTAGE",
          "DELIVERED",
          "RECEIVE_DELIVERY",
          reason,
          hash,
        );
        await transferDeliveryStock(
          tx,
          actor,
          id,
          item,
          damagedFromTransit,
          "IN_TRANSIT",
          "QUARANTINED",
          "QUARANTINE_DELIVERY",
          reason,
          hash,
        );
        await transferDeliveryStock(
          tx,
          actor,
          id,
          item,
          goodFromTransit,
          "IN_TRANSIT",
          "DELIVERED",
          "RECEIVE_DELIVERY",
          reason,
          hash,
        );
        await transferDeliveryStock(
          tx,
          actor,
          id,
          item,
          line.transit - damagedFromTransit - goodFromTransit,
          "IN_TRANSIT",
          "UNRESOLVED_SHORTAGE",
          "REPORT_SHORTAGE",
          reason,
          hash,
        );
        await tx.dispatchItem.update({
          where: { id: item.id },
          data: {
            verifiedReceivedQty: { increment: line.creditedQty },
            damagedReceivedQty: { increment: reservedDamage },
            unresolvedQty: line.missingQty,
          },
        });
        await tx.deliveryVerificationItem.create({
          data: {
            verificationId: verification.id,
            dispatchItemId: item.id,
            receivedQty: line.receivedQty,
            damagedQty: line.damagedQty,
            creditedQty: line.creditedQty,
            missingQty: line.missingQty,
            excessQty: line.excessQty,
            remarks: line.remarks,
          },
        });
        await recordReports(
          tx,
          actor,
          item,
          verification.id,
          line.reports,
          line.missingQty,
        );
      }
      const dispatchStatus = await refreshedReceiptStatus(tx, id);
      await tx.dispatch.update({
        where: { id },
        data: { status: dispatchStatus, version: { increment: 1 } },
      });
      await dispatchEvent(
        tx,
        actor,
        id,
        status === "VERIFIED" ? "DELIVERY_VERIFIED" : "PARTIAL_DELIVERY",
        {
          verificationId: verification.id,
          status,
          dispatchStatus,
          evidenceCount: data.evidenceIds.length,
          itemCount: lines.length,
        },
      );
      return { id: verification.id, status, dispatchId: id };
    },
  );
}
