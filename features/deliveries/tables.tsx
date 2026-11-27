import Link from "next/link";
import { ClipboardCheck, Truck, TriangleAlert } from "lucide-react";
import type { DispatchStatus, Role } from "@prisma/client";
import { EmptyState } from "@/components/shared";
import {
  dateTime,
  InventoryTable,
  StockQuantity,
} from "@/features/inventory/tables";
import { StatusBadge } from "@/features/operations/tables";
import type {
  deliveryNotifications,
  deliverySummary,
  getDispatch,
  listDiscrepancies,
  listDispatchEvents,
  listDispatches,
  listVerifications,
} from "@/services/deliveries-read";
import {
  discrepancyLabels,
  dispatchLabels,
  eventLabels,
  reviewLabels,
  verificationLabels,
} from "./labels";

type Dispatch = Awaited<ReturnType<typeof listDispatches>>["data"][number];
type Detail = Awaited<ReturnType<typeof getDispatch>>;
type Verification = Awaited<
  ReturnType<typeof listVerifications>
>["data"][number];
type Issue = Awaited<ReturnType<typeof listDiscrepancies>>["data"][number];
type Event = Awaited<ReturnType<typeof listDispatchEvents>>["data"][number];
type Summary = Awaited<ReturnType<typeof deliverySummary>>;
type Notification = Awaited<
  ReturnType<typeof deliveryNotifications>
>["data"][number];

export function detailLink(role: Role, id: string) {
  return role === "AUTHORITY"
    ? `/authority/dispatches/${id}`
    : role === "ADMIN"
      ? `/admin/dispatches/${id}`
      : `/officer/deliveries/${id}`;
}

export function DispatchStatusBadge({ status }: { status: DispatchStatus }) {
  return (
    <StatusBadge
      label={dispatchLabels[status]}
      active={status === "VERIFIED" || status === "IN_TRANSIT"}
    />
  );
}

export function DispatchTable({
  rows,
  role,
}: {
  rows: Dispatch[];
  role: Role;
}) {
  if (!rows.length)
    return (
      <EmptyState
        icon={Truck}
        title="No dispatches found"
        description="Dispatches that match your filters and area access will appear here."
      />
    );
  return (
    <InventoryTable
      caption="Dispatches"
      columns={[
        "Dispatch",
        "Operation",
        "Destination",
        "Rescue team",
        "Items",
        "Status",
        "Handover",
      ]}
    >
      {rows.map((row) => (
        <tr key={row.id}>
          <td>
            <Link className="inventory-link" href={detailLink(role, row.id)}>
              {row.dispatchCode}
            </Link>
            <small>{row.allocation.allocationCode}</small>
          </td>
          <td>{row.operation.title}</td>
          <td>
            {row.destinationArea.name}
            <small>{row.destinationArea.district}</small>
          </td>
          <td>{row.rescueTeam.name}</td>
          <td>{row._count.items}</td>
          <td>
            <DispatchStatusBadge status={row.status} />
          </td>
          <td>{row.dispatchedAt ? dateTime(row.dispatchedAt) : "—"}</td>
        </tr>
      ))}
    </InventoryTable>
  );
}

export function DeliveryItemsTable({ dispatch }: { dispatch: Detail }) {
  return (
    <InventoryTable
      caption="Delivery items"
      columns={[
        "Resource and source",
        "Expected",
        "Verified against dispatch",
        "Usable delivered",
        "Quarantined",
        "Outstanding",
        "Unresolved shortage",
      ]}
    >
      {dispatch.items.map((row) => (
        <tr key={row.id}>
          <td>
            <strong>{row.resource.name}</strong>
            <small>
              {row.inventoryLocation.name} ·{" "}
              {row.inventoryBatch?.batchNumber ?? "Unbatched"}
            </small>
          </td>
          {[
            row.expectedQty,
            row.verifiedReceivedQty,
            row.usableReceivedQty,
            row.damagedReceivedQty,
            row.outstandingQty,
            row.unresolvedQty,
          ].map((quantity, index) => (
            <td key={index}>
              <StockQuantity quantity={quantity} unit={row.resource.unit} />
            </td>
          ))}
        </tr>
      ))}
    </InventoryTable>
  );
}

export function DeliveryProgressCard({ dispatch }: { dispatch: Detail }) {
  const sent = !!dispatch.dispatchedAt;
  const complete = sent
    ? dispatch.items.filter((row) => row.outstandingQty === 0).length
    : 0;
  return (
    <article className="stat-card">
      <div className="stat-top">Dispatch lines received in full</div>
      <strong className="stat-value">
        {complete} / {dispatch.items.length}
      </strong>
      <p>
        {sent
          ? `Handover recorded ${dateTime(dispatch.dispatchedAt!)}`
          : "Awaiting recorded handover."}
      </p>
    </article>
  );
}

export function VerificationTimeline({
  verifications,
}: {
  verifications: Verification[];
}) {
  if (!verifications.length)
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No receipts recorded"
        description="Officer reports and evidence will appear after verification."
      />
    );
  return (
    <ol className="allocation-timeline">
      {verifications.map((verification) => (
        <li key={verification.id}>
          <div className="allocation-event-heading">
            <strong>{verificationLabels[verification.status]}</strong>
            <time dateTime={verification.observedAt.toISOString()}>
              {dateTime(verification.observedAt)}
            </time>
          </div>
          <small>
            {verification.officer.name} · Submitted{" "}
            {dateTime(verification.verifiedAt)}
          </small>
          {verification.remarks && (
            <p className="allocation-notes">{verification.remarks}</p>
          )}
          <InventoryTable
            caption="Quantities in this observation"
            columns={[
              "Resource",
              "Physically received",
              "Matched",
              "Damaged",
              "Missing",
              "Excess",
            ]}
          >
            {verification.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.dispatchItem.resource.name}</strong>
                  {item.remarks && (
                    <small className="allocation-notes">{item.remarks}</small>
                  )}
                </td>
                {[
                  item.receivedQty,
                  item.creditedQty,
                  item.damagedQty,
                  item.missingQty,
                  item.excessQty,
                ].map((quantity, index) => (
                  <td key={index}>
                    <StockQuantity
                      quantity={quantity}
                      unit={item.dispatchItem.resource.unit}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </InventoryTable>
          {verification.evidence.length > 0 && (
            <ul className="inventory-actions">
              {verification.evidence.map((photo) => (
                <li key={photo.id}>
                  <a
                    className="inventory-link"
                    href={`/api/delivery-evidence/${photo.id}`}
                  >
                    Download {photo.fileName}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

export function DispatchTimeline({ events }: { events: Event[] }) {
  if (!events.length)
    return (
      <p className="inventory-content inventory-muted">
        No dispatch events recorded.
      </p>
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
        const notes =
          typeof metadata.notes === "string"
            ? metadata.notes
            : typeof metadata.reason === "string"
              ? metadata.reason
              : "";
        return (
          <li key={event.id}>
            <div className="allocation-event-heading">
              <strong>{eventLabels[event.eventType]}</strong>
              <time dateTime={event.createdAt.toISOString()}>
                {dateTime(event.createdAt)}
              </time>
            </div>
            <small>{event.actor.name}</small>
            {notes && <p className="allocation-notes">{notes}</p>}
          </li>
        );
      })}
    </ol>
  );
}

export function DiscrepancyTable({ issues }: { issues: Issue[] }) {
  if (!issues.length)
    return (
      <EmptyState
        icon={TriangleAlert}
        title="No discrepancies found"
        description="Reported shortages, damage, excess, and other issues appear here."
      />
    );
  return (
    <InventoryTable
      caption="Delivery discrepancies"
      columns={[
        "Issue",
        "Resource",
        "Dispatch and area",
        "Reported",
        "Unresolved shortage",
        "Review status",
      ]}
    >
      {issues.map((row) => (
        <tr key={row.id}>
          <td>
            <Link
              className="inventory-link"
              href={`/authority/discrepancies/${row.id}`}
            >
              {discrepancyLabels[row.discrepancyType]}
            </Link>
            <small>{dateTime(row.createdAt)}</small>
          </td>
          <td>{row.dispatchItem.resource.name}</td>
          <td>
            {row.dispatch.dispatchCode}
            <small>{row.dispatch.destinationArea.name}</small>
          </td>
          <td>
            <StockQuantity
              quantity={row.reportedQty}
              unit={row.dispatchItem.resource.unit}
            />
          </td>
          <td>
            {row.discrepancyType === "SHORTAGE" ? (
              <StockQuantity
                quantity={row.remainingQty}
                unit={row.dispatchItem.resource.unit}
              />
            ) : (
              "—"
            )}
          </td>
          <td>
            <StatusBadge
              label={reviewLabels[row.status]}
              active={row.status === "RESOLVED"}
            />
          </td>
        </tr>
      ))}
    </InventoryTable>
  );
}

export function DeliverySummaryCards({
  summary,
  officer,
}: {
  summary: Summary;
  officer: boolean;
}) {
  const cards = officer
    ? [
        { label: "Pending deliveries", value: summary.pendingVerification },
        { label: "Partially verified", value: summary.partiallyVerified },
        {
          label: "Completed verifications",
          value: summary.completedVerifications,
        },
        { label: "Open discrepancies", value: summary.openDiscrepancies },
      ]
    : [
        { label: "Dispatched item lines", value: summary.dispatchedItems },
        { label: "Pending verification", value: summary.pendingVerification },
        { label: "Fully verified dispatches", value: summary.fullyVerified },
        { label: "Partially verified", value: summary.partiallyVerified },
        { label: "Open discrepancies", value: summary.openDiscrepancies },
      ];
  return (
    <div className="allocation-metrics">
      {cards.map(({ label, value }) => (
        <article className="stat-card" key={label}>
          <div className="stat-top">{label}</div>
          <strong className="stat-value">
            {value.toLocaleString("en-IN")}
          </strong>
        </article>
      ))}
    </div>
  );
}

export function ShortageAlert({ rows }: { rows: Summary["shortages"] }) {
  return rows.length ? (
    <InventoryTable
      caption="Shortages by resource"
      columns={["Resource", "Outstanding shortage"]}
    >
      {rows.map((row) => (
        <tr key={row.id}>
          <td>{row.name}</td>
          <td>
            <StockQuantity quantity={row.quantity} unit={row.unit} />
          </td>
        </tr>
      ))}
    </InventoryTable>
  ) : (
    <p className="inventory-content inventory-muted">
      No outstanding shortages match these filters.
    </p>
  );
}

export function DeliveryNotifications({
  rows,
  role,
}: {
  rows: Notification[];
  role: Role;
}) {
  if (!rows.length)
    return (
      <p className="inventory-content inventory-muted">
        No delivery notifications yet.
      </p>
    );
  return (
    <ol className="allocation-timeline">
      {rows.map((row) => {
        const metadata =
          row.metadata &&
          typeof row.metadata === "object" &&
          !Array.isArray(row.metadata)
            ? row.metadata
            : {};
        const notes =
          row.eventType === "REVERIFICATION_REQUESTED" &&
          typeof metadata.notes === "string"
            ? metadata.notes
            : "";
        return (
          <li key={row.id}>
            <div className="allocation-event-heading">
              <Link
                className="inventory-link"
                href={detailLink(role, row.dispatch.id)}
              >
                {eventLabels[row.eventType]}
              </Link>
              <time dateTime={row.createdAt.toISOString()}>
                {dateTime(row.createdAt)}
              </time>
            </div>
            <small>
              {row.dispatch.dispatchCode} · {row.dispatch.destinationArea.name}
            </small>
            {notes && <p className="allocation-notes">{notes}</p>}
          </li>
        );
      })}
    </ol>
  );
}
