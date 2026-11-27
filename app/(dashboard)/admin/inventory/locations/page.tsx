import Link from "next/link";
import { MapPin } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { dashboardUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { listLocations } from "@/services/inventory-read";
import { locationQuery } from "@/validators/inventory";
import { NewLocationDialog } from "@/features/inventory/forms";
import {
  ActiveBadge,
  InventoryFilters,
  InventoryHeading,
  InventoryTable,
  Pagination,
  readFilters,
  type SearchParams,
} from "@/features/inventory/tables";

const pathname = "/admin/inventory/locations";
export default async function LocationsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("ADMIN");
  const filters = await readFilters(searchParams);
  const parsed = locationQuery.safeParse(filters);
  const [{ data, meta }, areas] = await Promise.all([
    listLocations(actor, parsed.success ? parsed.data : {}),
    prisma.area.findMany({
      select: { id: true, name: true, district: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return (
    <>
      <InventoryHeading
        title="Inventory locations"
        description="Manage storage sites and link them to officer assignment areas."
      >
        <NewLocationDialog areas={areas} />
      </InventoryHeading>
      <section className="panel">
        {!parsed.success && (
          <p className="error-banner m-5" role="alert">
            Some filters were invalid. Showing the default results.
          </p>
        )}
        <InventoryFilters
          pathname={pathname}
          filters={parsed.success ? filters : {}}
          searchLabel="Name or location code"
          fields={[
            { name: "district", label: "District" },
            { name: "state", label: "State" },
          ]}
          selects={[
            {
              name: "active",
              label: "Status",
              options: [
                { id: "true", name: "Active" },
                { id: "false", name: "Inactive" },
              ],
            },
          ]}
        />
        {data.length ? (
          <InventoryTable
            caption="Inventory locations"
            columns={[
              "Location",
              "District",
              "State",
              "Officer area",
              "Status",
            ]}
          >
            {data.map((location) => (
              <tr key={location.id}>
                <td>
                  <Link
                    className="inventory-link"
                    href={`${pathname}/${location.id}`}
                  >
                    {location.name}
                  </Link>
                  <small>{location.code}</small>
                </td>
                <td>{location.district}</td>
                <td>{location.state}</td>
                <td>{location.area?.name ?? "Unassigned"}</td>
                <td>
                  <ActiveBadge active={location.isActive} />
                </td>
              </tr>
            ))}
          </InventoryTable>
        ) : (
          <EmptyState
            icon={MapPin}
            title="No matching locations"
            description="Change the filters or add a storage site."
          />
        )}
        <Pagination
          meta={meta}
          pathname={pathname}
          filters={parsed.success ? filters : {}}
        />
      </section>
    </>
  );
}
