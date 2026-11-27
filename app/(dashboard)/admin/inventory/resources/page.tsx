import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dashboardUser } from "@/lib/permissions";
import { inventoryOptions, listResources } from "@/services/inventory-read";
import { resourceQuery } from "@/validators/inventory";
import {
  InventoryFilters,
  InventoryHeading,
  Pagination,
  readFilters,
  ResourceTable,
  type SearchParams,
} from "@/features/inventory/tables";

const pathname = "/admin/inventory/resources";
export default async function ResourcesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("ADMIN");
  const filters = await readFilters(searchParams);
  const parsed = resourceQuery.safeParse(filters);
  const [{ data, meta }, { categories }] = await Promise.all([
    listResources(actor, parsed.success ? parsed.data : {}),
    inventoryOptions(actor),
  ]);
  return (
    <>
      <InventoryHeading
        title="Resources"
        description="Register and maintain the resource catalog."
      >
        <Button asChild>
          <Link href={`${pathname}/new`}>
            <Plus size={17} /> Register resource
          </Link>
        </Button>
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
          searchLabel="Name or SKU"
          selects={[
            { name: "categoryId", label: "Category", options: categories },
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
        <ResourceTable resources={data} />
        <Pagination
          meta={meta}
          pathname={pathname}
          filters={parsed.success ? filters : {}}
        />
      </section>
    </>
  );
}
