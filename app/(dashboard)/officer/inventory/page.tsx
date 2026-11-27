import { StockPage } from "@/features/inventory/stock-page";
import type { SearchParams } from "@/features/inventory/tables";

export default function InventoryStockPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return <StockPage role="GROUND_OFFICER" searchParams={searchParams} />;
}
