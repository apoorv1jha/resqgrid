import type {
  DispatchEventType,
  DispatchStatus,
  DeliveryVerificationStatus,
  DiscrepancyType,
  DiscrepancyStatus,
} from "@prisma/client";
import type { resolutionActions } from "@/validators/deliveries";

export const dispatchLabels: Record<DispatchStatus, string> = {
  PREPARING: "Preparing",
  IN_TRANSIT: "In transit",
  PARTIALLY_VERIFIED: "Partially verified",
  VERIFIED: "Verified",
  DISCREPANCY_REPORTED: "Discrepancy reported",
  CANCELLED: "Cancelled",
};
export const verificationLabels: Record<DeliveryVerificationStatus, string> = {
  VERIFIED: "Verified",
  PARTIAL: "Partial receipt",
  DISCREPANCY: "Discrepancy recorded",
  REJECTED: "Rejected",
};
export const discrepancyLabels: Record<DiscrepancyType, string> = {
  SHORTAGE: "Shortage",
  EXCESS: "Excess",
  DAMAGED: "Damage",
  WRONG_RESOURCE: "Wrong resource",
  OTHER: "Other issue",
};
export const reviewLabels: Record<DiscrepancyStatus, string> = {
  OPEN: "Open",
  UNDER_REVIEW: "Under review",
  RESOLVED: "Resolved",
  ESCALATED: "Escalated",
};
export const eventLabels: Record<DispatchEventType, string> = {
  DISPATCH_CREATED: "Dispatch prepared",
  DISPATCH_SENT: "Dispatch sent · awaiting verification",
  DISPATCH_CANCELLED: "Prepared dispatch cancelled",
  DELIVERY_VERIFIED: "Receipt verified",
  PARTIAL_DELIVERY: "Delivery observation recorded",
  SHORTAGE_REPORTED: "Shortage reported",
  DAMAGE_REPORTED: "Damage reported",
  EXCESS_REPORTED: "Excess reported",
  ISSUE_REPORTED: "Delivery issue reported",
  DISCREPANCY_REVIEWED: "Discrepancy reviewed",
  DISCREPANCY_ESCALATED: "Discrepancy escalated",
  REVERIFICATION_REQUESTED: "Re-verification requested",
  DISCREPANCY_RESOLVED: "Discrepancy resolved",
};
export const resolutions: Record<
  DiscrepancyType,
  { id: (typeof resolutionActions)[number]; name: string }[]
> = {
  SHORTAGE: [
    { id: "FOLLOW_UP_RECEIVED", name: "Follow-up receipt recorded" },
    { id: "RECOVERY_VERIFIED", name: "Physical recovery verified" },
  ],
  DAMAGED: [{ id: "DAMAGE_QUARANTINED", name: "Damage quarantined" }],
  EXCESS: [{ id: "EXCESS_QUARANTINED", name: "Excess held separately" }],
  WRONG_RESOURCE: [
    { id: "ISSUE_DOCUMENTED", name: "Wrong resource documented" },
  ],
  OTHER: [{ id: "ISSUE_DOCUMENTED", name: "Issue documented" }],
};
