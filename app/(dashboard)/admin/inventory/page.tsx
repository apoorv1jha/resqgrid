import Link from "next/link";
import { PackagePlus, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dashboardUser } from "@/lib/permissions";
import { inventorySummary } from "@/services/inventory-read";
import {
  DistributionTable,
  InventoryHeading,
  InventorySummaryCards,
  PanelHeading,
  TransactionTable,
} from "@/features/inventory/tables";

export default async function InventoryOverview() {
  const summary = await inventorySummary(await dashboardUser("ADMIN"));
  return (
    <>
      <InventoryHeading
        title="Inventory overview"
        description="Track usable stock, maintenance and recent movements across inventory locations."
      >
        <Button asChild>
          <Link href="/admin/inventory/stock">
            <PackagePlus size={17} /> Manage stock
          </Link>
        </Button>
      </InventoryHeading>
      <InventorySummaryCards
        summary={summary}
        lowStockHref="/admin/inventory/stock?low=true"
      />
      <section className="panel">
        <PanelHeading
          title="Stock by unit"
          description="Quantities are grouped by unit across active resources and locations."
        />
        <DistributionTable rows={summary.byUnit} label="Unit" />
      </section>
      <div className="inventory-two-columns">
        <section className="panel">
          <PanelHeading title="Stock by category" />
          <DistributionTable rows={summary.byCategory} label="Category" />
        </section>
        <section className="panel">
          <PanelHeading title="Stock by location" />
          <DistributionTable rows={summary.byLocation} label="Location" />
        </section>
      </div>
      <section className="panel">
        <PanelHeading title="Recent transactions">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/inventory/transactions">
              <ScrollText size={16} /> Open ledger
            </Link>
          </Button>
        </PanelHeading>
        <TransactionTable transactions={summary.recentTransactions} />
      </section>
    </>
  );
}
