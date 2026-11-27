import { dashboardUser } from "@/lib/permissions";
import { inventoryOptions, listTransactions } from "@/services/inventory-read";
import { transactionQuery, transactionTypes } from "@/validators/inventory";
import {
  InventoryFilters,
  InventoryHeading,
  Pagination,
  readFilters,
  TransactionTable,
  transactionLabels,
  type SearchParams,
} from "@/features/inventory/tables";

const pathname = "/admin/inventory/transactions";
export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("ADMIN");
  const filters = await readFilters(searchParams);
  const parsed = transactionQuery.safeParse(filters);
  const [{ data, meta }, { resources, locations }] = await Promise.all([
    listTransactions(actor, parsed.success ? parsed.data : {}),
    inventoryOptions(actor),
  ]);
  return (
    <>
      <InventoryHeading
        title="Inventory transactions"
        description="Review permanent stock movements, recorded reasons and balance changes."
      />
      <section className="panel">
        {!parsed.success && (
          <p className="error-banner m-5" role="alert">
            Some filters were invalid. Showing the default results.
          </p>
        )}
        <InventoryFilters
          pathname={pathname}
          filters={parsed.success ? filters : {}}
          searchLabel="Resource or reason"
          selects={[
            { name: "resourceId", label: "Resource", options: resources },
            { name: "locationId", label: "Location", options: locations },
            {
              name: "transactionType",
              label: "Movement",
              options: transactionTypes.map((id) => ({
                id,
                name: transactionLabels[id],
              })),
            },
          ]}
        />
        <TransactionTable transactions={data} />
        <Pagination
          meta={meta}
          pathname={pathname}
          filters={parsed.success ? filters : {}}
        />
      </section>
    </>
  );
}
