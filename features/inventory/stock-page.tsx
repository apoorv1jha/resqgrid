import type { Role } from "@prisma/client";
import { dashboardUser } from "@/lib/permissions";
import { lowStockUnits } from "@/lib/inventory-quantity";
import {
  inventoryOptions,
  inventorySummary,
  listStock,
} from "@/services/inventory-read";
import { stockQuery } from "@/validators/inventory";
import { StockAdjustmentDialog, StockInDialog } from "./forms";
import {
  DistributionTable,
  InventoryFilters,
  InventoryHeading,
  Pagination,
  PanelHeading,
  readFilters,
  StockTable,
  type SearchParams,
} from "./tables";

const pages = {
  ADMIN: {
    path: "/admin/inventory/stock",
    title: "Stock management",
    description:
      "Receive stock, reconcile balances and record condition changes.",
  },
  AUTHORITY: {
    path: "/authority/inventory",
    title: "Inventory availability",
    description: "Find usable stock, check batch status and compare locations.",
  },
  GROUND_OFFICER: {
    path: "/officer/inventory",
    title: "Assigned area inventory",
    description:
      "Stock at active locations linked to your current area assignments.",
  },
};

export async function StockPage({
  role,
  searchParams,
}: {
  role: Role;
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser(role);
  const admin = role === "ADMIN";
  const page = pages[role];
  const filters = await readFilters(searchParams);
  const parsed = stockQuery.safeParse(filters);
  const [result, options, summary] = await Promise.all([
    listStock(actor, parsed.success ? parsed.data : {}),
    inventoryOptions(actor),
    admin ? null : inventorySummary(actor),
  ]);
  return (
    <div className="inventory-workspace">
      <InventoryHeading title={page.title} description={page.description}>
        {admin && (
          <>
            <StockInDialog
              resources={options.resources}
              locations={options.locations}
            />
            <StockAdjustmentDialog
              resources={options.resources}
              locations={options.locations}
            />
          </>
        )}
      </InventoryHeading>
      <section className="panel">
        <PanelHeading
          title="Stock by location and batch"
          description={
            admin
              ? `Low stock means ${lowStockUnits} units or fewer in a balance. Expired quantities appear under Unusable.`
              : "Expired quantities appear under Unusable."
          }
        />
        {!parsed.success && (
          <p className="error-banner mx-5" role="alert">
            Some filters were invalid. Showing the default results.
          </p>
        )}
        <InventoryFilters
          pathname={page.path}
          filters={parsed.success ? filters : {}}
          searchLabel="Name, SKU or batch"
          low={admin}
          selects={[
            {
              name: "locationId",
              label: "Location",
              options: options.locations,
            },
            {
              name: "categoryId",
              label: "Category",
              options: options.categories,
            },
            ...(admin
              ? [
                  {
                    name: "resourceId",
                    label: "Resource",
                    options: options.resources,
                  },
                ]
              : []),
          ]}
        />
        <StockTable stock={result.data} admin={admin} />
        <Pagination
          meta={result.meta}
          pathname={page.path}
          filters={parsed.success ? filters : {}}
        />
      </section>
      {summary && (
        <section className="panel">
          <PanelHeading
            title="Stock summary"
            description={
              role === "GROUND_OFFICER"
                ? "Totals across your assigned locations."
                : "Totals across all active locations."
            }
          />
          <DistributionTable rows={summary.byUnit} label="Unit" />
        </section>
      )}
    </div>
  );
}
