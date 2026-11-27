import Link from "next/link";
import {
  dateTime,
  InventoryFilters,
  InventoryHeading,
  InventoryTable,
  Pagination,
  readFilters,
  type SearchParams,
} from "@/features/inventory/tables";
import { dashboardUser } from "@/lib/permissions";
import { listAuditLog } from "@/services/audit-read";
import { paginationSchema } from "@/validators/users";

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("ADMIN");
  const filters = await readFilters(searchParams);
  const parsed = paginationSchema.safeParse(filters);
  const { data, meta } = await listAuditLog(
    actor,
    parsed.success ? parsed.data : {},
  );
  return (
    <div className="inventory-workspace">
      <InventoryHeading
        title="Audit log"
        description="Account, inventory, allocation, and delivery activity."
      />
      <section className="panel">
        <InventoryFilters
          pathname="/admin/audit"
          searchLabel="Action name"
          filters={parsed.success ? filters : {}}
        />
        {data.length ? (
          <InventoryTable
            caption="System audit log"
            columns={["Action", "Actor", "Record", "Time"]}
          >
            {data.map((entry) => (
              <tr key={entry.id}>
                <td>{entry.action}</td>
                <td>{entry.actor.name}</td>
                <td>
                  {entry.entityType}
                  {entry.entityType === "Dispatch" && (
                    <small>
                      <Link
                        className="inventory-link"
                        href={`/admin/dispatches/${entry.entityId}`}
                      >
                        Open dispatch
                      </Link>
                    </small>
                  )}
                </td>
                <td>{dateTime(entry.createdAt)}</td>
              </tr>
            ))}
          </InventoryTable>
        ) : (
          <p className="inventory-content inventory-muted">
            No audit events match this search.
          </p>
        )}
        <Pagination
          pathname="/admin/audit"
          filters={parsed.success ? filters : {}}
          meta={meta}
        />
      </section>
    </div>
  );
}
