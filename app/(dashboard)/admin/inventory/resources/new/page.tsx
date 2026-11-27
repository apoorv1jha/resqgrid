import Link from "next/link";
import { dashboardUser } from "@/lib/permissions";
import { inventoryOptions } from "@/services/inventory-read";
import { ResourceForm } from "@/features/inventory/forms";
import { InventoryHeading } from "@/features/inventory/tables";

export default async function NewResourcePage() {
  const { categories } = await inventoryOptions(await dashboardUser("ADMIN"));
  return (
    <>
      <InventoryHeading
        title="Register resource"
        description="Define the stock unit and tracking rules before receiving stock."
      />
      <section className="panel inventory-content">
        {categories.some((category) => category.isActive) ? (
          <ResourceForm categories={categories} />
        ) : (
          <p>
            Create an active{" "}
            <Link className="inventory-link" href="/admin/inventory/categories">
              resource category
            </Link>{" "}
            before registering a resource.
          </p>
        )}
      </section>
    </>
  );
}
