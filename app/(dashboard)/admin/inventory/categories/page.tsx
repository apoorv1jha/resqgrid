import { Layers } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { dashboardUser } from "@/lib/permissions";
import { listCategories } from "@/services/inventory-read";
import { categoryQuery } from "@/validators/inventory";
import { CategoryForm, EditCategoryDialog } from "@/features/inventory/forms";
import {
  ActiveBadge,
  InventoryFilters,
  InventoryHeading,
  InventoryTable,
  Pagination,
  PanelHeading,
  readFilters,
  type SearchParams,
} from "@/features/inventory/tables";

const pathname = "/admin/inventory/categories";
export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const actor = await dashboardUser("ADMIN");
  const filters = await readFilters(searchParams);
  const parsed = categoryQuery.safeParse(filters);
  const { data, meta } = await listCategories(
    actor,
    parsed.success ? parsed.data : {},
  );
  return (
    <>
      <InventoryHeading
        title="Resource categories"
        description="Group resources by purpose and control which categories accept new registrations."
      />
      <section className="panel">
        <PanelHeading title="New category" />
        <div className="inventory-content pt-0">
          <CategoryForm />
        </div>
      </section>
      <section className="panel">
        <PanelHeading title="Category catalog" />
        {!parsed.success && (
          <p className="error-banner mx-5" role="alert">
            Some filters were invalid. Showing the default results.
          </p>
        )}
        <InventoryFilters
          pathname={pathname}
          filters={parsed.success ? filters : {}}
          searchLabel="Category name"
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
            caption="Resource categories"
            columns={["Name", "Description", "Status", "Actions"]}
          >
            {data.map((category) => (
              <tr key={category.id}>
                <td>
                  <strong>{category.name}</strong>
                </td>
                <td className="inventory-wrap">
                  {category.description || "—"}
                </td>
                <td>
                  <ActiveBadge active={category.isActive} />
                </td>
                <td>
                  <EditCategoryDialog category={category} />
                </td>
              </tr>
            ))}
          </InventoryTable>
        ) : (
          <EmptyState
            icon={Layers}
            title="No matching categories"
            description="Change the filters or create a category."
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
