import "server-only";
import type { DiscrepancyType } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { inventoryId } from "@/validators/inventory";
import {
  requestReverification,
  resolveDiscrepancy,
  reviewDiscrepancy,
} from "@/validators/deliveries";
import {
  deliveryWrite,
  dispatchEvent,
  refreshedReceiptStatus,
} from "./delivery-transactions";
import type { Actor } from "./users";

const actions: Record<DiscrepancyType, readonly string[]> = {
  SHORTAGE: ["FOLLOW_UP_RECEIVED", "RECOVERY_VERIFIED"],
  DAMAGED: ["DAMAGE_QUARANTINED"],
  EXCESS: ["EXCESS_QUARANTINED"],
  WRONG_RESOURCE: ["ISSUE_DOCUMENTED"],
  OTHER: ["ISSUE_DOCUMENTED"],
};

export function reviewDeliveryIssue(
  actor: Actor,
  rawId: string,
  key: unknown,
  input: unknown,
  action: "review" | "reverify" | "resolve",
) {
  const id = inventoryId.parse(rawId);
  const resolution =
    action === "resolve" ? resolveDiscrepancy.parse(input) : undefined;
  const data =
    resolution ??
    (action === "review"
      ? reviewDiscrepancy.parse(input)
      : requestReverification.parse(input));
  return deliveryWrite(
    actor,
    "AUTHORITY",
    key,
    { action, id, data },
    async (tx) => {
      const discrepancy = await tx.deliveryDiscrepancy.findUniqueOrThrow({
        where: { id },
        include: { dispatchItem: true, verification: { select: { id: true } } },
      });
      if (discrepancy.status === "RESOLVED")
        throw new AppError(
          409,
          "ISSUE_RESOLVED",
          "This discrepancy has already been resolved.",
        );
      if (resolution) {
        if (!actions[discrepancy.discrepancyType].includes(resolution.action)) {
          throw new AppError(
            409,
            "RESOLUTION_INELIGIBLE",
            "Choose an action supported for this discrepancy type.",
          );
        }
        if (
          discrepancy.discrepancyType === "SHORTAGE" &&
          (discrepancy.remainingQty > 0 ||
            discrepancy.dispatchItem.unresolvedQty > 0)
        ) {
          throw new AppError(
            409,
            "SHORTAGE_UNRESOLVED",
            "An officer must record the physical follow-up receipt before resolving a shortage.",
          );
        }
        const updated = await tx.deliveryDiscrepancy.update({
          where: { id },
          data: {
            status: "RESOLVED",
            reviewedById: actor.id,
            resolutionNotes: data.notes,
            resolutionAction: resolution.action,
            resolvedAt: new Date(),
          },
        });
        const status = await refreshedReceiptStatus(tx, discrepancy.dispatchId);
        await tx.dispatch.update({
          where: { id: discrepancy.dispatchId },
          data: { status, version: { increment: 1 } },
        });
        await dispatchEvent(
          tx,
          actor,
          discrepancy.dispatchId,
          "DISCREPANCY_RESOLVED",
          { discrepancyId: id, notes: data.notes, action: resolution.action },
        );
        return updated;
      }
      const escalate = "escalate" in data && data.escalate === true;
      const updated = await tx.deliveryDiscrepancy.update({
        where: { id },
        data: {
          status: escalate ? "ESCALATED" : "UNDER_REVIEW",
          reviewedById: actor.id,
          resolutionNotes: data.notes,
        },
      });
      await dispatchEvent(
        tx,
        actor,
        discrepancy.dispatchId,
        action === "reverify"
          ? "REVERIFICATION_REQUESTED"
          : escalate
            ? "DISCREPANCY_ESCALATED"
            : "DISCREPANCY_REVIEWED",
        {
          discrepancyId: id,
          notes: data.notes,
          verificationId: discrepancy.verification.id,
        },
      );
      return updated;
    },
  );
}
