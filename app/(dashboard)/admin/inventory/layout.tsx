import { dashboardUser } from "@/lib/permissions";
import { InventoryNavigation } from "@/features/inventory/navigation";

export default async function InventoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await dashboardUser("ADMIN");
  return (
    <div className="inventory-workspace">
      <InventoryNavigation />
      {children}
    </div>
  );
}
