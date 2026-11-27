import Link from "next/link";
import type { Role } from "@prisma/client";
import { ClipboardList, PackagePlus, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared";
import { dashboardUser } from "@/lib/permissions";
import { dashboardFor } from "@/lib/policy";
import { inventoryOptions } from "@/services/inventory-read";
import {
  allocationSummary,
  getAllocation,
  getOperation,
  getTeam,
  listAllocationEvents,
  listAllocations,
  listOperations,
  listRequests,
  listTeams,
  operationOptions,
} from "@/services/operations-read";
import {
  allocationQuery,
  operationsQuery,
  requestsQuery,
  teamQuery,
} from "@/validators/operations";
import { inventoryPageDetail } from "@/features/inventory/detail";
import {
  ActiveBadge,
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
import { CancellationDialog, CoordinationNoteForm } from "./allocation-actions";
import { AllocationWizard } from "./allocation-wizard";
import {
  allocationLabels,
  choices,
  eventLabels,
  operationLabels,
  organizationLabels,
  priorityLabels,
  teamLabels,
} from "./labels";
import {
  AssignTeamForm,
  EndTeamAssignment,
  OperationForm,
  RescueTeamForm,
  ResourceRequestForm,
} from "./management-forms";
import {
  AllocationItemsTable,
  AllocationStatusBadge,
  AllocationTable,
  AllocationTimeline,
  OperationTable,
  RescueTeamTable,
  ResourceRequestsTable,
  StatusBadge,
} from "./tables";

function InvalidFilters({ invalid }: { invalid: boolean }) {
  return invalid ? (
    <p className="error-banner mx-5" role="alert">
      Some filters were invalid. Showing the default results.
    </p>
  ) : null;
}

export async function TeamsPage({
  role,
  searchParams,
}: {
  role: "ADMIN" | "AUTHORITY";
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const pathname = `${dashboardFor[role]}/rescue-teams`;
  const filters = await readFilters(searchParams);
  const parsed = teamQuery.safeParse(filters);
  const result = await listTeams(actor, parsed.success ? parsed.data : {});
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="Rescue teams"
        description="Directory and operational availability of rescue teams."
      >
        {role === "ADMIN" && (
          <Button asChild>
            <Link href={`${pathname}/new`}>
              <Plus size={17} /> Register team
            </Link>
          </Button>
        )}
      </InventoryHeading>
      <section className="panel">
        <InvalidFilters invalid={!parsed.success} />
        <InventoryFilters
          pathname={pathname}
          filters={parsed.success ? filters : {}}
          searchLabel="Name or team code"
          selects={[
            {
              name: "organizationType",
              label: "Organization",
              options: choices(organizationLabels),
            },
            {
              name: "status",
              label: "Availability",
              options: choices(teamLabels),
            },
            {
              name: "active",
              label: "Directory status",
              options: choices({ true: "Active", false: "Inactive" }),
            },
          ]}
        />
        <RescueTeamTable teams={result.data} role={role} />
        <Pagination
          meta={result.meta}
          pathname={pathname}
          filters={parsed.success ? filters : {}}
        />
      </section>
    </div>
  );
}

export async function NewTeamPage() {
  await dashboardUser("ADMIN");
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="Register rescue team"
        description="Add a directory record for team coordination."
      />
      <section className="panel inventory-content">
        <RescueTeamForm />
      </section>
    </div>
  );
}

export async function TeamPage({
  role,
  id,
}: {
  role: "ADMIN" | "AUTHORITY";
  id: string;
}) {
  const actor = await dashboardUser(role);
  const team = await inventoryPageDetail(getTeam(actor, id));
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={team.name}
        description={`${team.code} · ${organizationLabels[team.organizationType]}`}
      >
        <ActiveBadge active={team.isActive} />
        <StatusBadge label={teamLabels[team.operationalStatus]} />
      </InventoryHeading>
      <section className="panel">
        <PanelHeading title="Team details" />
        <div className="inventory-content pt-0">
          {role === "ADMIN" ? (
            <RescueTeamForm team={team} />
          ) : (
            <dl className="inventory-details">
              <div>
                <dt>Base location</dt>
                <dd>{team.baseLocation ?? "—"}</dd>
              </div>
              <div>
                <dt>Contact person</dt>
                <dd>{team.contactPerson ?? "—"}</dd>
              </div>
              <div>
                <dt>Contact phone</dt>
                <dd>{team.contactPhone ?? "—"}</dd>
              </div>
            </dl>
          )}
        </div>
      </section>
      <Button asChild variant="outline" className="justify-self-start">
        <Link
          href={`${dashboardFor[role]}/allocations?rescueTeamId=${team.id}`}
        >
          View team allocations
        </Link>
      </Button>
    </div>
  );
}

export async function OperationsPage({
  role,
  searchParams,
}: {
  role: "AUTHORITY" | "GROUND_OFFICER";
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const pathname = `${dashboardFor[role]}/operations`;
  const filters = await readFilters(searchParams);
  const parsed = operationsQuery.safeParse(filters);
  const [result, { areas }] = await Promise.all([
    listOperations(actor, parsed.success ? parsed.data : {}),
    operationOptions(actor),
  ]);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={
          role === "AUTHORITY"
            ? "Rescue operations"
            : "Assigned area operations"
        }
        description={
          role === "AUTHORITY"
            ? "Plan area operations, record resource needs and assign rescue teams."
            : "Plans, teams, and resource needs for your assigned areas."
        }
      >
        {role === "AUTHORITY" && (
          <Button asChild>
            <Link href={`${pathname}/new`}>
              <Plus size={17} /> New operation
            </Link>
          </Button>
        )}
      </InventoryHeading>
      <section className="panel">
        <InvalidFilters invalid={!parsed.success} />
        <InventoryFilters
          pathname={pathname}
          filters={parsed.success ? filters : {}}
          searchLabel="Operation title or code"
          selects={[
            { name: "areaId", label: "Area", options: areas },
            {
              name: "status",
              label: "Status",
              options: choices(operationLabels),
            },
            {
              name: "priority",
              label: "Priority",
              options: choices(priorityLabels),
            },
          ]}
        />
        <OperationTable operations={result.data} role={role} />
        <Pagination
          meta={result.meta}
          pathname={pathname}
          filters={parsed.success ? filters : {}}
        />
      </section>
    </div>
  );
}

export async function NewOperationPage() {
  const actor = await dashboardUser("AUTHORITY");
  const { areas } = await operationOptions(actor);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="New rescue operation"
        description="Record an operational plan for an existing area."
      />
      <section className="panel inventory-content">
        {areas.length ? (
          <OperationForm
            areas={areas.map((area) => ({
              id: area.id,
              name: `${area.name} · ${area.district}`,
            }))}
          />
        ) : (
          <EmptyState
            icon={ClipboardList}
            title="No areas available"
            description="An area must be registered before you can create an operation."
          />
        )}
      </section>
    </div>
  );
}

export async function OperationPage({
  role,
  id,
  searchParams,
}: {
  role: "AUTHORITY" | "GROUND_OFFICER";
  id: string;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const operation = await inventoryPageDetail(getOperation(actor, id));
  const base = dashboardFor[role];
  const filters = await readFilters(searchParams);
  const parsed = requestsQuery.safeParse(filters);
  const [requests, allocations, options] = await Promise.all([
    listRequests(actor, operation.id, parsed.success ? parsed.data : {}),
    listAllocations(actor, { operationId: operation.id, pageSize: 5 }),
    role === "AUTHORITY" ? operationOptions(actor) : null,
  ]);
  const reservable =
    operation.status === "PLANNED" || operation.status === "ACTIVE";
  const manage =
    role === "AUTHORITY" && (reservable || operation.status === "ON_HOLD");
  const teams =
    options?.teams.filter(
      (team) => team.isActive && team.operationalStatus === "AVAILABLE",
    ) ?? [];
  const resources =
    options?.resources.filter((resource) => resource.isActive) ?? [];
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={operation.title}
        description={`${operation.operationCode} · ${operation.area.name} · ${priorityLabels[operation.priority]} priority`}
      >
        <StatusBadge
          label={operationLabels[operation.status]}
          active={operation.status === "ACTIVE"}
        />
        {manage && reservable && (
          <Button asChild>
            <Link
              href={`/authority/allocations/new?operationId=${operation.id}`}
            >
              <PackagePlus size={17} /> Reserve resources
            </Link>
          </Button>
        )}
      </InventoryHeading>
      <section className="panel">
        <PanelHeading title="Operational plan" />
        <div className="inventory-content pt-0">
          {manage ? (
            <OperationForm operation={operation} />
          ) : (
            <p className="allocation-notes">{operation.description}</p>
          )}
        </div>
      </section>
      <section className="panel">
        <PanelHeading title="Rescue team assignments" />
        {operation.teams.length ? (
          <InventoryTable
            caption="Teams for this operation"
            columns={[
              "Team",
              "Organization",
              "Assignment",
              ...(manage ? ["Actions"] : []),
            ]}
          >
            {operation.teams.map(({ rescueTeam, isActive }) => (
              <tr key={rescueTeam.id}>
                <td>
                  <strong>{rescueTeam.name}</strong>
                  <small>
                    {rescueTeam.code}
                    {rescueTeam.baseLocation && ` · ${rescueTeam.baseLocation}`}
                  </small>
                </td>
                <td>{organizationLabels[rescueTeam.organizationType]}</td>
                <td>
                  <StatusBadge
                    label={isActive ? "Assigned" : "Ended"}
                    active={isActive}
                  />
                </td>
                {manage && (
                  <td>
                    {isActive && (
                      <EndTeamAssignment
                        operationId={operation.id}
                        team={rescueTeam}
                      />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </InventoryTable>
        ) : (
          <EmptyState
            icon={Users}
            title="No teams assigned"
            description="Team assignments will appear here once recorded."
          />
        )}
        {manage && reservable && (
          <div className="inventory-content">
            {teams.length ? (
              <AssignTeamForm operationId={operation.id} teams={teams} />
            ) : (
              <p className="inventory-muted">
                There are no available teams to assign.
              </p>
            )}
          </div>
        )}
      </section>
      <section className="panel">
        <PanelHeading
          title="Resource requests"
          description="Reserved quantities show the inventory held for this operation."
        />
        <ResourceRequestsTable
          requests={requests.data}
          manage={manage}
          showAvailability={role === "AUTHORITY"}
        />
        <Pagination
          meta={requests.meta}
          pathname={`${base}/operations/${operation.id}`}
          filters={{}}
        />
        {manage && (
          <div className="inventory-content">
            {resources.length ? (
              <ResourceRequestForm
                operationId={operation.id}
                resources={resources}
              />
            ) : (
              <p className="inventory-muted">
                An active resource must be registered before you can add a
                request.
              </p>
            )}
          </div>
        )}
      </section>
      <section className="panel">
        <PanelHeading title="Operation allocations">
          <Link
            className="inventory-link"
            href={`${base}/allocations?operationId=${operation.id}`}
          >
            View all
          </Link>
        </PanelHeading>
        <AllocationTable allocations={allocations.data} role={role} />
      </section>
    </div>
  );
}

export async function AllocationsPage({
  role,
  searchParams,
}: {
  role: Role;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const pathname = `${dashboardFor[role]}/allocations`;
  const filters = await readFilters(searchParams);
  const parsed = allocationQuery.safeParse(filters);
  const query = parsed.success ? parsed.data : {};
  const [result, options, summary] = await Promise.all([
    listAllocations(actor, query),
    operationOptions(actor),
    role === "AUTHORITY" ? allocationSummary(actor, query) : null,
  ]);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={
          role === "AUTHORITY"
            ? "Resource allocations"
            : role === "ADMIN"
              ? "Allocation history"
              : "Assigned area allocations"
        }
        description={
          role === "AUTHORITY"
            ? "Reserve usable inventory and track the resources held for each operation."
            : "Review inventory reservations and the teams assigned to them."
        }
      >
        {role === "AUTHORITY" && (
          <Button asChild>
            <Link href={`${pathname}/new`}>
              <PackagePlus size={17} /> New allocation
            </Link>
          </Button>
        )}
      </InventoryHeading>
      <section className="panel">
        <PanelHeading title="Filter allocations" />
        <InvalidFilters invalid={!parsed.success} />
        <InventoryFilters
          pathname={pathname}
          filters={parsed.success ? filters : {}}
          searchLabel="Allocation code"
          selects={[
            { name: "areaId", label: "Area", options: options.areas },
            {
              name: "operationId",
              label: "Operation",
              options: options.operations.map(({ id, title }) => ({
                id,
                name: title,
              })),
            },
            {
              name: "resourceId",
              label: "Resource",
              options: options.resources,
            },
            { name: "rescueTeamId", label: "Team", options: options.teams },
            {
              name: "status",
              label: "Status",
              options: choices(allocationLabels),
            },
          ]}
          fields={[
            { name: "from", label: "From date", type: "date" },
            { name: "to", label: "To date", type: "date" },
          ]}
        />
      </section>
      {summary && (
        <>
          <div className="allocation-metrics">
            {[
              ["Total operations", summary.totalOperations],
              ["Active operations", summary.activeOperations],
              ["Active allocations", summary.activeAllocations],
              ["Pending resource requests", summary.pendingRequests],
            ].map(([label, value]) => (
              <article className="stat-card" key={label}>
                <div className="stat-top">{label}</div>
                <strong className="stat-value">{value}</strong>
              </article>
            ))}
          </div>
          <div className="inventory-two-columns">
            <section className="panel">
              <PanelHeading title="Active reservations by unit" />
              {summary.reservedByUnit.length ? (
                <ul className="allocation-unit-list">
                  {summary.reservedByUnit.map((row) => (
                    <li key={row.unit}>
                      <StockQuantity quantity={row.quantity} unit={row.unit} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="inventory-content inventory-muted">
                  No active reservations match these filters.
                </p>
              )}
            </section>
            <section className="panel">
              <PanelHeading
                title="Resource shortages"
                description="Unreserved requests compared with usable inventory."
              />
              {summary.shortages.length ? (
                <InventoryTable
                  caption="Resource shortages"
                  columns={["Resource", "Remaining", "Usable", "Shortage"]}
                >
                  {summary.shortages.map((row) => (
                    <tr key={row.resource.id}>
                      <td>
                        <strong>{row.resource.name}</strong>
                      </td>
                      <td>
                        <StockQuantity
                          quantity={row.remainingQty}
                          unit={row.resource.unit}
                        />
                      </td>
                      <td>
                        <StockQuantity
                          quantity={row.usableQty}
                          unit={row.resource.unit}
                        />
                      </td>
                      <td>
                        <StockQuantity
                          quantity={row.shortageQty}
                          unit={row.resource.unit}
                        />
                      </td>
                    </tr>
                  ))}
                </InventoryTable>
              ) : (
                <p className="inventory-content inventory-muted">
                  No shortages across open requests in this area and operation
                  scope.
                </p>
              )}
            </section>
          </div>
        </>
      )}
      <section className="panel">
        <PanelHeading title="Allocation history" />
        <AllocationTable allocations={result.data} role={role} />
        <Pagination
          meta={result.meta}
          pathname={pathname}
          filters={parsed.success ? filters : {}}
        />
      </section>
      {summary && (
        <section className="panel">
          <PanelHeading title="Recent allocation activity" />
          {summary.recentActivity.length ? (
            <InventoryTable
              caption="Recent allocation activity"
              columns={["Event", "Allocation", "Time"]}
            >
              {summary.recentActivity.map((event) => (
                <tr key={event.id}>
                  <td>{eventLabels[event.eventType]}</td>
                  <td>
                    <Link
                      className="inventory-link"
                      href={`${pathname}/${event.allocationId}`}
                    >
                      {event.allocation.allocationCode}
                    </Link>
                  </td>
                  <td>{dateTime(event.createdAt)}</td>
                </tr>
              ))}
            </InventoryTable>
          ) : (
            <p className="inventory-content inventory-muted">
              No allocation activity matches these filters.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export async function NewAllocationPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("AUTHORITY");
  const [options, inventory, filters] = await Promise.all([
    operationOptions(actor),
    inventoryOptions(actor),
    readFilters(searchParams),
  ]);
  const operations = options.operations.filter(
    (row) => row.status === "PLANNED" || row.status === "ACTIVE",
  );
  const teams = options.teams.filter(
    (team) => team.isActive && team.operationalStatus !== "UNAVAILABLE",
  );
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="New resource allocation"
        description="Select an operation, team, and usable stock. Review all items before confirming the reservation."
      />
      <section className="panel inventory-content">
        {operations.length && teams.length ? (
          <AllocationWizard
            operations={operations.map((row) => ({
              id: row.id,
              name: `${row.title} · ${row.area.name}`,
            }))}
            teams={teams.map((team) => ({
              id: team.id,
              name: `${team.name} · ${team.code}`,
              available: team.operationalStatus === "AVAILABLE",
            }))}
            resources={options.resources.filter((row) => row.isActive)}
            locations={inventory.locations
              .filter((row) => row.isActive)
              .map((row) => ({
                id: row.id,
                name: `${row.name} · ${row.code}`,
              }))}
            initialOperation={
              operations.find((row) => row.id === filters.operationId)?.id
            }
          />
        ) : (
          <EmptyState
            icon={PackagePlus}
            title="Allocation prerequisites are missing"
            description="Create a planned or active operation and register an available team before reserving stock."
          />
        )}
      </section>
    </div>
  );
}

export async function AllocationDetails({
  role,
  id,
  searchParams,
}: {
  role: Role;
  id: string;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const allocation = await inventoryPageDetail(getAllocation(actor, id));
  const filters = await readFilters(searchParams);
  const parsed = requestsQuery.safeParse(filters);
  const events =
    role === "GROUND_OFFICER"
      ? null
      : await listAllocationEvents(
          actor,
          allocation.id,
          parsed.success ? parsed.data : {},
        );
  const editable =
    role === "AUTHORITY" &&
    (allocation.status === "RESERVED" ||
      allocation.status === "PARTIALLY_RELEASED") &&
    ["PLANNED", "ACTIVE", "ON_HOLD"].includes(allocation.operation.status) &&
    allocation.items.every((line) => line.dispatchableQty === line.reservedQty);
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title={allocation.allocationCode}
        description={`${allocation.operation.title} · ${allocation.operation.area.name}`}
      >
        <AllocationStatusBadge status={allocation.status} />
        {role === "AUTHORITY" &&
          ["PLANNED", "ACTIVE"].includes(allocation.operation.status) &&
          allocation.items.some((item) => item.dispatchableQty > 0) && (
            <Button asChild>
              <Link
                href={`/authority/dispatches/new?allocationId=${allocation.id}`}
              >
                Prepare dispatch
              </Link>
            </Button>
          )}
        {editable && allocation.items.every((line) => !line.dispatchedQty) && (
          <CancellationDialog
            id={allocation.id}
            code={allocation.allocationCode}
          />
        )}
      </InventoryHeading>
      {role === "AUTHORITY" &&
        allocation.status === "RESERVED" &&
        filters.created === "1" && (
          <p className="inventory-confirmed" role="status">
            Allocation recorded. Inventory is reserved.
          </p>
        )}
      <section className="panel">
        <PanelHeading title="Allocation details" />
        <dl className="inventory-details inventory-content pt-0">
          <div>
            <dt>Operation</dt>
            <dd>
              {role === "ADMIN" ? (
                allocation.operation.title
              ) : (
                <Link
                  className="inventory-link"
                  href={`${dashboardFor[role]}/operations/${allocation.operation.id}`}
                >
                  {allocation.operation.title}
                </Link>
              )}
            </dd>
          </div>
          <div>
            <dt>Rescue team</dt>
            <dd>
              {allocation.rescueTeam.name} ·{" "}
              {organizationLabels[allocation.rescueTeam.organizationType]}
            </dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>{dateTime(allocation.createdAt)}</dd>
          </div>
          {allocation.rescueTeam.baseLocation && (
            <div>
              <dt>Team base</dt>
              <dd>{allocation.rescueTeam.baseLocation}</dd>
            </div>
          )}
        </dl>
        <div className="inventory-content pt-0">
          {editable ? (
            <CoordinationNoteForm
              id={allocation.id}
              notes={allocation.coordinationNotes}
            />
          ) : (
            <>
              <h3>Coordination notes</h3>
              <p className="allocation-notes">
                {allocation.coordinationNotes || "No notes recorded."}
              </p>
            </>
          )}
        </div>
      </section>
      <section className="panel">
        <PanelHeading
          title="Expected resources"
          description="Active reservations show the stock currently held for the operation."
        />
        <AllocationItemsTable allocation={allocation} editable={editable} />
      </section>
      {events && (
        <section className="panel">
          <PanelHeading title="Allocation timeline" />
          <AllocationTimeline events={events.data} admin={role === "ADMIN"} />
          <Pagination
            meta={events.meta}
            pathname={`${dashboardFor[role]}/allocations/${allocation.id}`}
            filters={{}}
          />
        </section>
      )}
    </div>
  );
}
