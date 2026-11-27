import Link from "next/link";
import type { Role } from "@prisma/client";
import { ClipboardCheck, Plus, Truck } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { dashboardUser } from "@/lib/permissions";
import { inventoryPageDetail } from "@/features/inventory/detail";
import {
  dateTime,
  InventoryFilters,
  InventoryHeading,
  InventoryTable,
  Pagination,
  PanelHeading,
  readFilters,
  StockQuantity,
  type SearchParams,
} from "@/features/inventory/tables";
import { choices, organizationLabels } from "@/features/operations/labels";
import { StatusBadge } from "@/features/operations/tables";
import {
  deliveryNotifications,
  deliverySummary,
  dispatchOptions,
  eligibleDispatchAllocations,
  getDiscrepancy,
  getDispatch,
  listDiscrepancies,
  listDispatchEvents,
  listDispatches,
  listVerifications,
} from "@/services/deliveries-read";
import { canVerify } from "@/services/delivery-transactions";
import {
  deliveryPage,
  discrepancyQuery,
  dispatchQuery,
} from "@/validators/deliveries";
import { DispatchAction, DispatchForm } from "./dispatch-form";
import { DeliveryVerificationForm } from "./verification-form";
import { DiscrepancyReviewDialog } from "./discrepancy-review";
import {
  discrepancyLabels,
  dispatchLabels,
  reviewLabels,
  verificationLabels,
} from "./labels";
import {
  DeliveryItemsTable,
  DeliveryNotifications,
  DeliveryProgressCard,
  DeliverySummaryCards,
  DiscrepancyTable,
  DispatchStatusBadge,
  DispatchTable,
  DispatchTimeline,
  detailLink,
  ShortageAlert,
  VerificationTimeline,
} from "./tables";

type Options = Awaited<ReturnType<typeof dispatchOptions>>;
const dates = [
  { name: "from", label: "From date", type: "date" as const },
  { name: "to", label: "To date", type: "date" as const },
];

function filterOptions(options: Options) {
  return [
    { name: "areaId", label: "Destination area", options: options.areas },
    { name: "operationId", label: "Operation", options: options.operations },
    { name: "rescueTeamId", label: "Rescue team", options: options.teams },
    { name: "resourceId", label: "Resource", options: options.resources },
  ];
}

export async function DispatchListPage({
  role,
  dashboard,
  searchParams,
}: {
  role: Role;
  dashboard?: boolean;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const officer = role === "GROUND_OFFICER";
  const pathname = officer
    ? "/officer/deliveries"
    : role === "ADMIN"
      ? "/admin/dispatches"
      : dashboard
        ? "/authority/deliveries"
        : "/authority/dispatches";
  const filters = await readFilters(searchParams);
  const parsed = dispatchQuery.safeParse(filters);
  const query = parsed.success ? parsed.data : {};
  const [result, options, summary, notices] = await Promise.all([
    listDispatches(actor, query),
    dispatchOptions(actor),
    dashboard ? deliverySummary(actor, query) : null,
    dashboard ? deliveryNotifications(actor, { pageSize: 8 }) : null,
  ]);
  const statuses = officer
    ? choices(dispatchLabels).filter(
        (row) => row.id !== "PREPARING" && row.id !== "CANCELLED",
      )
    : choices(dispatchLabels);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={
          officer
            ? "Assigned deliveries"
            : dashboard
              ? "Delivery overview"
              : role === "ADMIN"
                ? "Dispatch audit"
                : "Dispatches"
        }
        description={
          officer
            ? "Review physical receipts and deliveries for your assigned destinations."
            : "Track handovers, field receipts, and delivery discrepancies."
        }
      >
        {role === "AUTHORITY" && (
          <>
            <Button asChild>
              <Link href="/authority/dispatches/new">
                <Plus size={17} /> Prepare dispatch
              </Link>
            </Button>
            {dashboard && (
              <Button asChild variant="outline">
                <Link href="/authority/discrepancies">
                  Review discrepancies
                </Link>
              </Button>
            )}
          </>
        )}
      </InventoryHeading>
      <section className="panel">
        <PanelHeading title="Filter dispatches" />
        {!parsed.success && (
          <p className="error-banner mx-5" role="alert">
            Some filters were invalid. Showing default results.
          </p>
        )}
        <InventoryFilters
          pathname={pathname}
          filters={parsed.success ? filters : {}}
          searchLabel="Dispatch code"
          selects={[
            ...filterOptions(options),
            { name: "status", label: "Dispatch status", options: statuses },
          ]}
          fields={dates}
        />
      </section>
      {summary && (
        <>
          <DeliverySummaryCards summary={summary} officer={officer} />
          {!officer && (
            <div className="inventory-two-columns">
              <section className="panel">
                <PanelHeading title="Unresolved shortages" />
                <ShortageAlert rows={summary.shortages} />
              </section>
              <section className="panel">
                <PanelHeading title="Reported damage" />
                {summary.damage.length ? (
                  <InventoryTable
                    caption="Reported damage"
                    columns={["Resource", "Damaged quantities"]}
                  >
                    {summary.damage.map((row) => (
                      <tr key={row.id}>
                        <td>{row.name}</td>
                        <td>
                          <StockQuantity
                            quantity={row.quantity}
                            unit={row.unit}
                          />
                        </td>
                      </tr>
                    ))}
                  </InventoryTable>
                ) : (
                  <p className="inventory-content inventory-muted">
                    No damage reports match these filters.
                  </p>
                )}
              </section>
            </div>
          )}
        </>
      )}
      <section className="panel">
        <PanelHeading
          title={officer ? "Deliveries in your areas" : "Dispatch records"}
        />
        <DispatchTable rows={result.data} role={role} />
        <Pagination
          meta={result.meta}
          pathname={pathname}
          filters={parsed.success ? filters : {}}
        />
      </section>
      {notices && (
        <section className="panel">
          <PanelHeading title="Delivery notifications" />
          <DeliveryNotifications rows={notices.data} role={role} />
        </section>
      )}
      {summary && (
        <section className="panel">
          <PanelHeading
            title={officer ? "My recent verifications" : "Recent verifications"}
          />
          {summary.recentVerifications.length ? (
            <InventoryTable
              caption="Recent verifications"
              columns={["Dispatch", "Result", "Observed at"]}
            >
              {summary.recentVerifications.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link
                      className="inventory-link"
                      href={detailLink(role, row.dispatch.id)}
                    >
                      {row.dispatch.dispatchCode}
                    </Link>
                  </td>
                  <td>{verificationLabels[row.status]}</td>
                  <td>{dateTime(row.observedAt)}</td>
                </tr>
              ))}
            </InventoryTable>
          ) : (
            <p className="inventory-content inventory-muted">
              No verifications match these filters.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export async function NewDispatchPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("AUTHORITY");
  const [allocations, { areas }, filters] = await Promise.all([
    eligibleDispatchAllocations(),
    dispatchOptions(actor),
    readFilters(searchParams),
  ]);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="Prepare dispatch"
        description="Choose the reserved lines and destination for a recorded movement."
      />
      <section className="panel inventory-content">
        {allocations.length && areas.length ? (
          <DispatchForm
            allocations={allocations}
            areas={areas.map((area) => ({
              id: area.id,
              name: `${area.name} · ${area.district}`,
            }))}
            initialAllocation={
              allocations.find((row) => row.id === filters.allocationId)?.id
            }
          />
        ) : (
          <EmptyState
            icon={Truck}
            title="No eligible allocations"
            description="Reserve stock for a planned or active operation first."
          />
        )}
      </section>
    </div>
  );
}

export async function DispatchDetails({
  role,
  id,
  searchParams,
}: {
  role: Role;
  id: string;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const dispatch = await inventoryPageDetail(getDispatch(actor, id));
  const filters = await readFilters(searchParams);
  const parsed = deliveryPage.safeParse(filters);
  const [verifications, events] = await Promise.all([
    listVerifications(actor, id, parsed.success ? parsed.data : {}),
    listDispatchEvents(actor, id, { pageSize: 20 }),
  ]);
  const pathname = detailLink(role, id);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={dispatch.dispatchCode}
        description={`${dispatch.operation.title} · ${dispatch.destinationArea.name}`}
      >
        <DispatchStatusBadge status={dispatch.status} />
        {role === "AUTHORITY" && dispatch.status === "PREPARING" && (
          <>
            <DispatchAction dispatchId={id} />
            <DispatchAction dispatchId={id} cancel />
          </>
        )}
        {role === "GROUND_OFFICER" && canVerify(dispatch.status) && (
          <Button asChild>
            <Link href={`${pathname}/verify`}>
              <ClipboardCheck size={17} /> Verify delivery
            </Link>
          </Button>
        )}
      </InventoryHeading>
      {filters.verified === "1" &&
        verifications.data.some((row) => row.officerId === actor.id) && (
          <p className="inventory-confirmed" role="status">
            Verification recorded.
          </p>
        )}
      <div className="inventory-two-columns">
        <section className="panel">
          <PanelHeading title="Dispatch details" />
          <dl className="inventory-details inventory-content pt-0">
            <div>
              <dt>Allocation</dt>
              <dd>
                {role === "GROUND_OFFICER" ? (
                  dispatch.allocation.allocationCode
                ) : (
                  <Link
                    className="inventory-link"
                    href={`/${role === "ADMIN" ? "admin" : "authority"}/allocations/${dispatch.allocation.id}`}
                  >
                    {dispatch.allocation.allocationCode}
                  </Link>
                )}
              </dd>
            </div>
            <div>
              <dt>Rescue team</dt>
              <dd>
                {dispatch.rescueTeam.name} ·{" "}
                {organizationLabels[dispatch.rescueTeam.organizationType]}
              </dd>
            </div>
            <div>
              <dt>Destination</dt>
              <dd>
                {dispatch.destinationArea.name},{" "}
                {dispatch.destinationArea.district}
              </dd>
            </div>
            <div>
              <dt>Prepared at</dt>
              <dd>{dateTime(dispatch.createdAt)}</dd>
            </div>
            {dispatch.coordinationNotes && (
              <div className="inventory-wide">
                <dt>Coordination notes</dt>
                <dd className="allocation-notes">
                  {dispatch.coordinationNotes}
                </dd>
              </div>
            )}
          </dl>
        </section>
        <DeliveryProgressCard dispatch={dispatch} />
      </div>
      <section className="panel">
        <PanelHeading title="Expected and received resources" />
        <DeliveryItemsTable dispatch={dispatch} />
      </section>
      <section className="panel">
        <PanelHeading title="Verification history" />
        <VerificationTimeline verifications={verifications.data} />
        <Pagination
          meta={verifications.meta}
          pathname={pathname}
          filters={{}}
        />
      </section>
      <section className="panel">
        <PanelHeading title="Recent dispatch events" />
        <DispatchTimeline events={events.data} />
      </section>
    </div>
  );
}

export async function VerifyPage({ id }: { id: string }) {
  const actor = await dashboardUser("GROUND_OFFICER");
  const dispatch = await inventoryPageDetail(getDispatch(actor, id));
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="Verify physical delivery"
        description={`${dispatch.dispatchCode} · ${dispatch.destinationArea.name}`}
      />
      <section className="panel inventory-content">
        {canVerify(dispatch.status) ? (
          <DeliveryVerificationForm
            dispatchId={id}
            lines={dispatch.items}
            version={dispatch.version}
          />
        ) : (
          <EmptyState
            icon={ClipboardCheck}
            title="Verification unavailable"
            description="This dispatch has completed verification."
          />
        )}
      </section>
    </div>
  );
}

export async function DiscrepanciesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("AUTHORITY");
  const filters = await readFilters(searchParams);
  const parsed = discrepancyQuery.safeParse(filters);
  const [options, result] = await Promise.all([
    dispatchOptions(actor),
    listDiscrepancies(actor, parsed.success ? parsed.data : {}),
  ]);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="Delivery discrepancies"
        description="Review field reports and record evidence-supported follow-up actions."
      />
      <section className="panel">
        <InventoryFilters
          pathname="/authority/discrepancies"
          filters={parsed.success ? filters : {}}
          searchLabel="Dispatch code"
          selects={[
            ...filterOptions(options),
            {
              name: "type",
              label: "Type",
              options: choices(discrepancyLabels),
            },
            {
              name: "status",
              label: "Review status",
              options: choices(reviewLabels),
            },
          ]}
          fields={dates}
        />
        {!parsed.success && (
          <p className="error-banner mx-5" role="alert">
            Some filters were invalid. Showing default results.
          </p>
        )}
        <DiscrepancyTable issues={result.data} />
        <Pagination
          meta={result.meta}
          pathname="/authority/discrepancies"
          filters={parsed.success ? filters : {}}
        />
      </section>
    </div>
  );
}

export async function DiscrepancyPage({ id }: { id: string }) {
  const actor = await dashboardUser("AUTHORITY");
  const issue = await inventoryPageDetail(getDiscrepancy(actor, id));
  const events = await listDispatchEvents(actor, issue.dispatchId, {
    pageSize: 20,
  });
  const relevant = events.data.filter((event) => {
    const m = event.metadata;
    return (
      m &&
      typeof m === "object" &&
      !Array.isArray(m) &&
      m.discrepancyId === issue.id
    );
  });
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={`${discrepancyLabels[issue.discrepancyType]} · ${issue.dispatchItem.resource.name}`}
        description={`${issue.dispatch.dispatchCode} · ${issue.dispatch.destinationArea.name}`}
      >
        <StatusBadge
          label={reviewLabels[issue.status]}
          active={issue.status === "RESOLVED"}
        />
        <Button asChild variant="outline">
          <Link href={detailLink("AUTHORITY", issue.dispatchId)}>
            Open dispatch
          </Link>
        </Button>
      </InventoryHeading>
      <section className="panel">
        <PanelHeading title="Discrepancy review" />
        <dl className="inventory-details inventory-content pt-0">
          <div>
            <dt>Reported quantity</dt>
            <dd>
              <StockQuantity
                quantity={issue.reportedQty}
                unit={issue.dispatchItem.resource.unit}
              />
            </dd>
          </div>
          {issue.discrepancyType === "SHORTAGE" && (
            <div>
              <dt>Outstanding</dt>
              <dd>
                <StockQuantity
                  quantity={issue.remainingQty}
                  unit={issue.dispatchItem.resource.unit}
                />
              </dd>
            </div>
          )}
          <div>
            <dt>Reported by</dt>
            <dd>{issue.reportedBy.name}</dd>
          </div>
          {issue.reviewedBy && (
            <div>
              <dt>Latest reviewer</dt>
              <dd>{issue.reviewedBy.name}</dd>
            </div>
          )}
          {issue.resolutionNotes && (
            <div className="inventory-wide">
              <dt>Latest review notes</dt>
              <dd className="allocation-notes">{issue.resolutionNotes}</dd>
            </div>
          )}
        </dl>
        {issue.status !== "RESOLVED" && (
          <div className="inventory-actions inventory-content pt-0">
            {(["review", "request-reverification", "resolve"] as const).map(
              (action) => (
                <DiscrepancyReviewDialog
                  key={action}
                  id={id}
                  action={action}
                  type={issue.discrepancyType}
                  remainingQty={issue.remainingQty}
                />
              ),
            )}
          </div>
        )}
      </section>
      <section className="panel">
        <PanelHeading title="Original verification and evidence" />
        <VerificationTimeline verifications={[issue.verification]} />
      </section>
      <section className="panel">
        <PanelHeading title="Recent review events" />
        <DispatchTimeline events={relevant} />
      </section>
    </div>
  );
}
