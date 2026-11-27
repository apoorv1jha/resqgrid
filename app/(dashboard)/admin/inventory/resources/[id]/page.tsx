import Link from "next/link";
import { dashboardUser } from "@/lib/permissions";
import {
  getResource,
  inventoryOptions,
  listStock,
} from "@/services/inventory-read";
import { ResourceForm } from "@/features/inventory/forms";
import { inventoryPageDetail } from "@/features/inventory/detail";
import {
  ActiveBadge,
  InventoryHeading,
  PanelHeading,
  StockTable,
  type SearchParams,
} from "@/features/inventory/tables";
import { unitLabels } from "@/lib/inventory-quantity";

export default async function ResourceDetails({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("ADMIN");
  const resource = await inventoryPageDetail(
    getResource(actor, (await params).id),
  );
  const [{ categories }, { data: stock }, { registered }] = await Promise.all([
    inventoryOptions(actor),
    listStock(actor, { resourceId: resource.id, pageSize: 5 }),
    searchParams,
  ]);
  return (
    <>
      <InventoryHeading
        title={resource.name}
        description={`${resource.sku} · ${resource.category.name} · ${unitLabels[resource.unit]}`}
      >
        <ActiveBadge active={resource.isActive} />
      </InventoryHeading>
      {registered === "1" && (
        <p className="inventory-confirmed" role="status">
          Resource registered.
        </p>
      )}
      <section className="panel">
        <PanelHeading
          title="Resource details"
          description="The unit and expiry policy are locked once a resource has stock history."
        />
        <div className="inventory-content pt-0">
          <ResourceForm resource={resource} categories={categories} />
        </div>
      </section>
      <section className="panel">
        <PanelHeading title="Stock balances">
          <Link
            className="inventory-link"
            href={`/admin/inventory/stock?resourceId=${resource.id}`}
          >
            View all
          </Link>
        </PanelHeading>
        <StockTable stock={stock} />
      </section>
    </>
  );
}
