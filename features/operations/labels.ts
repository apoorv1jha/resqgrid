import type {
  AllocationEventType,
  AllocationStatus,
  OperationPriority,
  OperationStatus,
  OrganizationType,
  ResourceRequestStatus,
  TeamStatus,
} from "@prisma/client";

export const organizationLabels: Record<OrganizationType, string> = {
  NDRF: "NDRF",
  SDRF: "SDRF",
  FIRE_SERVICE: "Fire service",
  POLICE: "Police",
  MEDICAL: "Medical",
  VOLUNTEER: "Volunteer",
  OTHER: "Other",
};
export const teamLabels: Record<TeamStatus, string> = {
  AVAILABLE: "Available",
  ASSIGNED: "Assigned",
  UNAVAILABLE: "Unavailable",
};
export const priorityLabels: Record<OperationPriority, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};
export const operationLabels: Record<OperationStatus, string> = {
  PLANNED: "Planned",
  ACTIVE: "Active",
  ON_HOLD: "On hold",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const requestLabels: Record<ResourceRequestStatus, string> = {
  PENDING: "Pending",
  PARTIALLY_ALLOCATED: "Partially covered",
  ALLOCATED: "Covered in full",
  CANCELLED: "Cancelled",
};
export const allocationLabels: Record<AllocationStatus, string> = {
  RESERVED: "Reserved",
  DISPATCHED: "Dispatched",
  PARTIALLY_RELEASED: "Partially released",
  CANCELLED: "Cancelled",
  RELEASED: "Released",
};
export const eventLabels: Record<AllocationEventType, string> = {
  ALLOCATION_CREATED: "Allocation created",
  ALLOCATION_MODIFIED: "Allocation modified",
  RESERVATION_CREATED: "Stock reserved",
  RESERVATION_RELEASED: "Reservation released",
  ALLOCATION_CANCELLED: "Allocation cancelled",
  COORDINATION_NOTE_ADDED: "Coordination note recorded",
};

export function choices(labels: Record<string, string>) {
  return Object.entries(labels).map(([id, name]) => ({ id, name }));
}
