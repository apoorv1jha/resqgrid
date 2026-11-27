import Link from "next/link";
import { dashboardUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getLocation, listStock } from "@/services/inventory-read";
import { LocationForm } from "@/features/inventory/forms";
import { inventoryPageDetail } from "@/features/inventory/detail";
import {
  ActiveBadge,
  InventoryHeading,
  PanelHeading,
  StockTable,
  type SearchParams,
} from "@/features/inventory/tables";

export default async function LocationDetails({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("ADMIN");
  const location = await inventoryPageDetail(
    getLocation(actor, (await params).id),
  );
  const [areas, { data: stock }, { registered }] = await Promise.all([
    prisma.area.findMany({
      select: { id: true, name: true, district: true },
      orderBy: { name: "asc" },
    }),
    listStock(actor, { locationId: location.id, pageSize: 10 }),
    searchParams,
  ]);
  return (
    <>
      <InventoryHeading
        title={location.name}
        description={`${location.code} · ${location.district}, ${location.state}`}
      >
        <ActiveBadge active={location.isActive} />
      </InventoryHeading>
      {registered === "1" && (
        <p className="inventory-confirmed" role="status">
          Location created.
        </p>
      )}
      <section className="panel">
        <PanelHeading
          title="Location details"
          description="Ground officers see stock here when the location is linked to an area assigned to them."
        />
        <div className="inventory-content pt-0">
          <LocationForm location={location} areas={areas} />
        </div>
      </section>
      <section className="panel">
        <PanelHeading title="Stock at this location">
          <Link
            className="inventory-link"
            href={`/admin/inventory/stock?locationId=${location.id}`}
          >
            View all
          </Link>
        </PanelHeading>
        <StockTable stock={stock} />
      </section>
    </>
  );
}
