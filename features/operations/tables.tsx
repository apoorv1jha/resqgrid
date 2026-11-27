import Link from "next/link";
import { ClipboardList, Package, Users } from "lucide-react";
import type { AllocationStatus, ResourceUnit, Role } from "@prisma/client";
import { EmptyState } from "@/components/shared";
import { dashboardFor } from "@/lib/policy";
import { units } from "@/lib/inventory-quantity";
import type {
  getAllocation,
  listAllocationEvents,
  listAllocations,
  listOperations,
  listRequests,
  listTeams,
} from "@/services/operations-read";
import {
  ActiveBadge,
  dateTime,
  InventoryTable,
  StockQuantity,
} from "@/features/inventory/tables";
import { AllocationItemActions } from "./allocation-actions";
import {
  allocationLabels,
  eventLabels,
  operationLabels,
  organizationLabels,
  priorityLabels,
  requestLabels,
  teamLabels,
} from "./labels";
import { RequestActions } from "./management-forms";

type Team = Awaited<ReturnType<typeof listTeams>>["data"][number];
type Operation = Awaited<ReturnType<typeof listOperations>>["data"][number];
type Request = Awaited<ReturnType<typeof listRequests>>["data"][number];
type Allocation = Awaited<ReturnType<typeof listAllocations>>["data"][number];
type Detail = Awaited<ReturnType<typeof getAllocation>>;
type Event = Awaited<ReturnType<typeof listAllocationEvents>>["data"][number];

export function StatusBadge({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  return (
    <span className={`status-badge ${active ? "active" : "inactive"}`}>
      <span />
      {label}
    </span>
  );
}

export function AllocationStatusBadge({
  status,
}: {
  status: AllocationStatus;
}) {
  return (
    <StatusBadge
      label={allocationLabels[status]}
      active={status === "RESERVED" || status === "PARTIALLY_RELEASED"}
    />
  );
}

export function RescueTeamTable({
  teams,
  role,
}: {
  teams: Team[];
  role: Role;
}) {
  if (!teams.length)
    return (
      <EmptyState
        icon={Users}
        title="No rescue teams found"
        description="Teams appear here after they are registered."
      />
    );
  return (
    <InventoryTable
      caption="Rescue teams"
      columns={["Team", "Organization", "Base", "Availability", "Status"]}
    >
      {teams.map((team) => (
        <tr key={team.id}>
          <td>
            <Link
              className="inventory-link"
              href={`${dashboardFor[role]}/rescue-teams/${team.id}`}
            >
              {team.name}
            </Link>
            <small>{team.code}</small>
          </td>
          <td>{organizationLabels[team.organizationType]}</td>
          <td>{team.baseLocation ?? "—"}</td>
          <td>
            <StatusBadge
              label={teamLabels[team.operationalStatus]}
              active={team.operationalStatus === "AVAILABLE"}
            />
          </td>
          <td>
            <ActiveBadge active={team.isActive} />
          </td>
        </tr>
      ))}
    </InventoryTable>
  );
}

export function OperationTable({
  operations,
  role,
}: {
  operations: Operation[];
  role: Role;
}) {
  if (!operations.length)
    return (
      <EmptyState
        icon={ClipboardList}
        title="No rescue operations found"
        description="Operations will appear here when they match your filters and area access."
      />
    );
  return (
    <InventoryTable
      caption="Rescue operations"
      columns={["Operation", "Area", "Priority", "Status", "Created"]}
    >
      {operations.map((operation) => (
        <tr key={operation.id}>
          <td>
            <Link
              className="inventory-link"
              href={`${dashboardFor[role]}/operations/${operation.id}`}
            >
              {operation.title}
            </Link>
            <small>{operation.operationCode}</small>
          </td>
          <td>
            {operation.area.name}
            <small>
              {operation.area.district}, {operation.area.state}
            </small>
          </td>
          <td>
            <strong>{priorityLabels[operation.priority]}</strong>
          </td>
          <td>
            <StatusBadge
              label={operationLabels[operation.status]}
              active={operation.status === "ACTIVE"}
            />
          </td>
          <td>{dateTime(operation.createdAt)}</td>
        </tr>
      ))}
    </InventoryTable>
  );
}

export function ResourceRequestsTable({
  requests,
  manage,
  showAvailability,
}: {
  requests: Request[];
  manage: boolean;
  showAvailability: boolean;
}) {
  if (!requests.length)
    return (
      <EmptyState
        icon={Package}
        title="No resource requests"
        description="Resource needs for this operation will appear here."
      />
    );
  return (
    <InventoryTable
      caption="Resource requests"
      columns={[
        "Resource",
        "Requested",
        "Reserved",
        "Dispatched",
        "Remaining",
        ...(showAvailability ? ["Usable inventory"] : []),
        "Status",
        ...(manage ? ["Actions"] : []),
      ]}
    >
      {requests.map((request) => (
        <tr key={request.id}>
          <td>
            <strong>{request.resource.name}</strong>
            <small>{request.resource.sku}</small>
            {request.notes && (
              <small className="allocation-notes">{request.notes}</small>
            )}
          </td>
          <td>
            <StockQuantity
              quantity={request.requestedQty}
              unit={request.resource.unit}
            />
          </td>
          <td>
            <StockQuantity
              quantity={request.fulfilledQty}
              unit={request.resource.unit}
            />
          </td>
          <td>
            <StockQuantity
              quantity={request.dispatchedQty ?? 0}
              unit={request.resource.unit}
            />
          </td>
          <td>
            <StockQuantity
              quantity={request.remainingQty}
              unit={request.resource.unit}
            />
          </td>
          {showAvailability && (
            <td>
              <StockQuantity
                quantity={request.usableQty ?? 0}
                unit={request.resource.unit}
              />
            </td>
          )}
          <td>
            <StatusBadge
              label={requestLabels[request.status]}
              active={request.status === "ALLOCATED"}
            />
          </td>
          {manage && (
            <td>
              {request.status !== "CANCELLED" && (
                <RequestActions
                  operationId={request.operationId}
                  request={request}
                />
              )}
            </td>
          )}
        </tr>
      ))}
    </InventoryTable>
  );
}

export function AllocationTable({
  allocations,
  role,
}: {
  allocations: Allocation[];
  role: Role;
}) {
  if (!allocations.length)
    return (
      <EmptyState
        icon={Package}
        title="No allocations found"
        description="Reservations will appear here when they match your filters and area access."
      />
    );
  return (
    <InventoryTable
      caption="Allocations"
      columns={[
        "Allocation",
        "Operation",
        "Area",
        "Rescue team",
        "Status",
        "Created",
      ]}
    >
      {allocations.map((item) => (
        <tr key={item.id}>
          <td>
            <Link
              className="inventory-link"
              href={`${dashboardFor[role]}/allocations/${item.id}`}
            >
              {item.allocationCode}
            </Link>
          </td>
          <td>
            {item.operation.title}
            <small>{item.operation.operationCode}</small>
          </td>
          <td>{item.operation.area.name}</td>
          <td>
            {item.rescueTeam.name}
            <small>
              {organizationLabels[item.rescueTeam.organizationType]}
            </small>
          </td>
          <td>
            <AllocationStatusBadge status={item.status} />
          </td>
          <td>{dateTime(item.createdAt)}</td>
        </tr>
      ))}
    </InventoryTable>
  );
}

export function AllocationItemsTable({
  allocation,
  editable,
}: {
  allocation: Detail;
  editable: boolean;
}) {
  return (
    <InventoryTable
      caption="Allocation items"
      columns={[
        "Resource",
        "Location and batch",
        "Ever reserved",
        "Released",
        "Dispatched",
        "Active reservation",
        ...(editable ? ["Actions"] : []),
      ]}
    >
      {allocation.items.map((item) => (
        <tr key={item.id}>
          <td>
            <strong>{item.resource.name}</strong>
            <small>{item.resource.sku}</small>
          </td>
          <td>
            {item.inventoryLocation.name}
            <small>{item.inventoryBatch?.batchNumber ?? "Unbatched"}</small>
            {item.inventoryBatch?.expiryDate && (
              <small>
                Expires{" "}
                {item.inventoryBatch.expiryDate.toISOString().slice(0, 10)}
              </small>
            )}
          </td>
          <td>
            <StockQuantity quantity={item.quantity} unit={item.resource.unit} />
          </td>
          <td>
            <StockQuantity
              quantity={item.releasedQty}
              unit={item.resource.unit}
            />
          </td>
          <td>
            <StockQuantity
              quantity={item.dispatchedQty ?? 0}
              unit={item.resource.unit}
            />
          </td>
          <td>
            <StockQuantity
              quantity={item.reservedQty}
              unit={item.resource.unit}
            />
          </td>
          {editable && (
            <td>
              <AllocationItemActions
                allocationId={allocation.id}
                item={item}
                canIncrease={
                  allocation.operation.status === "PLANNED" ||
                  allocation.operation.status === "ACTIVE"
                }
              />
            </td>
          )}
        </tr>
      ))}
    </InventoryTable>
  );
}

export function AllocationTimeline({
  events,
  admin,
}: {
  events: Event[];
  admin: boolean;
}) {
  if (!events.length)
    return (
      <EmptyState
        icon={ClipboardList}
        title="No allocation events"
        description="Activity appears after an allocation is changed."
      />
    );
  return (
    <ol className="allocation-timeline">
      {events.map((event) => {
        const metadata =
          event.metadata &&
          typeof event.metadata === "object" &&
          !Array.isArray(event.metadata)
            ? event.metadata
            : {};
        const quantity =
          typeof metadata.quantity === "number" &&
          units.includes(metadata.unit as ResourceUnit)
            ? metadata.quantity
            : null;
        return (
          <li key={event.id}>
            <div className="allocation-event-heading">
              <strong>{eventLabels[event.eventType]}</strong>
              <time dateTime={event.createdAt.toISOString()}>
                {dateTime(event.createdAt)}
              </time>
            </div>
            <small>{event.actor.name}</small>
            {quantity !== null && (
              <p>
                {typeof metadata.resourceName === "string"
                  ? metadata.resourceName
                  : "Quantity"}{" "}
                ·{" "}
                <StockQuantity
                  quantity={quantity}
                  unit={metadata.unit as ResourceUnit}
                />
              </p>
            )}
            {typeof metadata.reason === "string" && <p>{metadata.reason}</p>}
            {typeof metadata.notes === "string" && (
              <p className="allocation-notes">
                {metadata.notes || "Coordination notes cleared."}
              </p>
            )}
            {admin && typeof metadata.ledgerId === "string" && (
              <Link
                className="inventory-link"
                href={`/admin/inventory/transactions/${metadata.ledgerId}`}
              >
                View ledger transaction
              </Link>
            )}
          </li>
        );
      })}
    </ol>
  );
}
