import Link from "next/link";
import { dashboardUser } from "@/lib/permissions";
import { getTransaction } from "@/services/inventory-read";
import { inventoryPageDetail } from "@/features/inventory/detail";
import {
  dateTime,
  InventoryHeading,
  InventoryTable,
  PanelHeading,
  StockQuantity,
  transactionLabels,
} from "@/features/inventory/tables";

const balances = [
  ["availableQty", "Available"],
  ["reservedQty", "Reserved"],
  ["inTransitQty", "In transit"],
  ["deliveredQty", "Delivered"],
  ["inUseQty", "In use"],
  ["maintenanceQty", "Maintenance"],
  ["unusableQty", "Unusable"],
  ["lostQty", "Lost"],
  ["unresolvedQty", "Unresolved shortage"],
  ["quarantinedQty", "Quarantined"],
] as const;

export default async function TransactionDetails({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await dashboardUser("ADMIN");
  const transaction = await inventoryPageDetail(
    getTransaction(actor, (await params).id),
  );
  const before = transaction.beforeState as Record<string, number>;
  const after = transaction.afterState as Record<string, number>;
  return (
    <>
      <InventoryHeading
        title={transactionLabels[transaction.transactionType]}
        description={`${transaction.resource.name} · ${transaction.location.name}`}
      />
      <section className="panel">
        <PanelHeading title="Ledger entry" />
        <dl className="inventory-content inventory-details pt-0">
          <div>
            <dt>Quantity</dt>
            <dd>
              <StockQuantity
                quantity={transaction.quantity}
                unit={transaction.unit}
              />
            </dd>
          </div>
          <div>
            <dt>Batch</dt>
            <dd>{transaction.batch?.batchNumber ?? "Unbatched"}</dd>
          </div>
          <div>
            <dt>Recorded by</dt>
            <dd>{transaction.performedBy.name}</dd>
          </div>
          <div>
            <dt>Recorded at</dt>
            <dd>{dateTime(transaction.createdAt)}</dd>
          </div>
          <div className="inventory-wide">
            <dt>Reason</dt>
            <dd>{transaction.reason}</dd>
          </div>
          {transaction.disposition && (
            <div>
              <dt>Disposition</dt>
              <dd>
                {transaction.disposition === "DAMAGED" ? "Damaged" : "Expired"}
              </dd>
            </div>
          )}
          {transaction.referenceType && (
            <div>
              <dt>
                {transaction.referenceType === "ALLOCATION"
                  ? "Allocation reference"
                  : transaction.referenceType}
              </dt>
              <dd>
                {transaction.referenceType === "DISPATCH" &&
                transaction.referenceId ? (
                  <Link
                    className="inventory-link"
                    href={`/admin/dispatches/${transaction.referenceId}`}
                  >
                    {transaction.referenceId}
                  </Link>
                ) : transaction.referenceType === "ALLOCATION" &&
                  transaction.referenceId ? (
                  <Link
                    className="inventory-link"
                    href={`/admin/allocations/${transaction.referenceId}`}
                  >
                    {transaction.referenceId}
                  </Link>
                ) : (
                  transaction.referenceId
                )}
              </dd>
            </div>
          )}
          <div className="inventory-wide">
            <dt>Ledger ID</dt>
            <dd>
              <code>{transaction.id}</code>
            </dd>
          </div>
        </dl>
      </section>
      <section className="panel">
        <PanelHeading
          title="Recorded balance change"
          description="Snapshots show the stock balances at the time this movement was posted."
        />
        <InventoryTable
          caption="Before and after balances"
          columns={["Balance", "Before", "After"]}
        >
          {balances.map(([key, label]) => (
            <tr key={key}>
              <td>
                <strong>{label}</strong>
              </td>
              <td>
                <StockQuantity
                  quantity={before[key] ?? 0}
                  unit={transaction.unit}
                />
              </td>
              <td
                className={
                  before[key] !== after[key] ? "inventory-changed" : undefined
                }
              >
                <StockQuantity
                  quantity={after[key] ?? 0}
                  unit={transaction.unit}
                />
              </td>
            </tr>
          ))}
        </InventoryTable>
      </section>
    </>
  );
}
