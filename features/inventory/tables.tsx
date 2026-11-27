import Link from "next/link";
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  PackageSearch,
} from "lucide-react";
import type { ResourceUnit } from "@prisma/client";
import { EmptyState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatQuantity, unitLabels } from "@/lib/inventory-quantity";
import type {
  inventorySummary,
  listResources,
  listStock,
  listTransactions,
} from "@/services/inventory-read";
import { MaintenanceDialog, StockAdjustmentDialog } from "./forms";

type Stock = Awaited<ReturnType<typeof listStock>>["data"][number];
type Transaction = Awaited<ReturnType<typeof listTransactions>>["data"][number];
type Summary = Awaited<ReturnType<typeof inventorySummary>>;
type Meta = Awaited<ReturnType<typeof listStock>>["meta"];
export type Filters = Record<string, string | undefined>;
export type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;
type Select = {
  name: string;
  label: string;
  options: { id: string; name: string }[];
};

export const transactionLabels: Record<Transaction["transactionType"], string> =
  {
    STOCK_IN: "Stock received",
    STOCK_ADJUSTMENT_IN: "Increase adjustment",
    STOCK_ADJUSTMENT_OUT: "Decrease adjustment",
    MARK_MAINTENANCE: "Sent to maintenance",
    RESTORE_FROM_MAINTENANCE: "Restored from maintenance",
    MARK_UNUSABLE: "Marked unusable",
    RESERVE: "Reserved for allocation",
    RELEASE: "Released reservation",
    DISPATCH: "Dispatch handover",
    RECEIVE_DELIVERY: "Delivery received",
    REPORT_SHORTAGE: "Shortage recorded",
    QUARANTINE_DELIVERY: "Delivery quarantined",
  };

export function InventoryHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-heading inventory-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="inventory-actions">{children}</div>}
    </div>
  );
}

export function PanelHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="panel-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function StockQuantity({
  quantity,
  unit,
}: {
  quantity: number;
  unit: ResourceUnit;
}) {
  return (
    <span className="inventory-quantity">
      {formatQuantity(quantity, unit)}{" "}
      <span className="inventory-muted">{unitLabels[unit]}</span>
    </span>
  );
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <span className={`status-badge ${active ? "active" : "inactive"}`}>
      <span />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

export function InventoryTable({
  caption,
  columns,
  children,
}: {
  caption: string;
  columns: string[];
  children: React.ReactNode;
}) {
  return (
    <div
      className="table-scroll inventory-table"
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export async function readFilters(
  searchParams: SearchParams,
): Promise<Filters> {
  return Object.fromEntries(
    Object.entries(await searchParams).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && Boolean(entry[1].trim()),
    ),
  );
}

function pageLink(path: string, filters: Filters, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value && key !== "page") params.set(key, value);
  params.set("page", String(page));
  return `${path}?${params}`;
}

export function Pagination({
  meta,
  pathname,
  filters,
}: {
  meta: Meta;
  pathname: string;
  filters: Filters;
}) {
  const lastPage = Math.max(meta.totalPages, 1);
  return (
    <nav className="table-footer" aria-label="Inventory pagination">
      <span>
        {meta.total.toLocaleString("en-IN")}{" "}
        {meta.total === 1 ? "result" : "results"} · Page {meta.page} of{" "}
        {lastPage}
      </span>
      <div>
        {meta.page > 1 && (
          <Button asChild variant="outline" size="icon">
            <Link
              aria-label="Previous page"
              href={pageLink(
                pathname,
                filters,
                Math.min(lastPage, meta.page - 1),
              )}
            >
              <ChevronLeft size={17} />
            </Link>
          </Button>
        )}
        {meta.page < lastPage && (
          <Button asChild variant="outline" size="icon">
            <Link
              aria-label="Next page"
              href={pageLink(pathname, filters, meta.page + 1)}
            >
              <ChevronRight size={17} />
            </Link>
          </Button>
        )}
      </div>
    </nav>
  );
}

export function InventoryFilters({
  pathname,
  filters,
  searchLabel,
  selects = [],
  fields = [],
  low = false,
}: {
  pathname: string;
  filters: Filters;
  searchLabel?: string;
  selects?: Select[];
  fields?: { name: string; label: string; type?: "date" }[];
  low?: boolean;
}) {
  return (
    <form method="get" action={pathname} className="inventory-filters">
      {searchLabel && (
        <label className="form-field">
          <span>Search</span>
          <Input
            name="search"
            type="search"
            defaultValue={filters.search}
            placeholder={searchLabel}
            maxLength={100}
          />
        </label>
      )}
      {selects.map(({ name, label, options }) => (
        <label className="form-field" key={name}>
          <span>{label}</span>
          <select
            className="input"
            name={name}
            defaultValue={filters[name] ?? ""}
          >
            <option value="">All</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      {fields.map(({ name, label, type }) => (
        <label className="form-field" key={name}>
          <span>{label}</span>
          <Input
            name={name}
            type={type}
            defaultValue={filters[name]}
            maxLength={100}
          />
        </label>
      ))}
      {low && (
        <label className="checkbox-label">
          <input
            name="low"
            type="checkbox"
            value="true"
            defaultChecked={filters.low === "true"}
          />{" "}
          Low stock
        </label>
      )}
      <div className="inventory-actions">
        <Button variant="outline" type="submit">
          <ListFilter size={16} /> Apply filters
        </Button>
        <Link className="inventory-link" href={pathname}>
          Clear
        </Link>
      </div>
    </form>
  );
}

export function ResourceTable({
  resources,
}: {
  resources: Awaited<ReturnType<typeof listResources>>["data"];
}) {
  if (!resources.length)
    return (
      <EmptyState
        icon={PackageSearch}
        title="No matching resources"
        description="Change the filters or register a resource."
      />
    );
  return (
    <InventoryTable
      caption="Resource catalog"
      columns={["Resource", "Category", "Unit", "Tracking", "Status"]}
    >
      {resources.map((r) => (
        <tr key={r.id}>
          <td>
            <Link
              className="inventory-link"
              href={`/admin/inventory/resources/${r.id}`}
            >
              {r.name}
            </Link>
            <small>{r.sku}</small>
          </td>
          <td>{r.category.name}</td>
          <td>{unitLabels[r.unit]}</td>
          <td>
            {r.requiresExpiryTracking
              ? "Expiry tracked"
              : "Optional lot tracking"}
            {r.isConsumable && <small>Consumable</small>}
          </td>
          <td>
            <ActiveBadge active={r.isActive} />
          </td>
        </tr>
      ))}
    </InventoryTable>
  );
}

export function StockTable({
  stock,
  admin = false,
}: {
  stock: Stock[];
  admin?: boolean;
}) {
  if (!stock.length)
    return (
      <EmptyState
        icon={Boxes}
        title="No matching stock balances"
        description={
          admin
            ? "Change the filters or record a stock receipt."
            : "Stock will appear here when it is recorded for a location you can access."
        }
      />
    );
  return (
    <InventoryTable
      caption="Inventory stock balances"
      columns={[
        "Resource",
        "Location",
        "Batch",
        "Usable",
        "Reserved",
        "Maintenance",
        "Unusable",
        "Status",
        ...(admin
          ? ["In transit", "Delivered", "Unresolved", "Quarantined", "Actions"]
          : []),
      ]}
    >
      {stock.map((s) => {
        const active = s.resource.isActive && s.location.isActive;
        const status = s.expired
          ? "Expired"
          : !active
            ? "Inactive"
            : s.usableQty === 0
              ? "No usable stock"
              : s.lowStock
                ? "Low stock"
                : "Available";
        return (
          <tr key={s.id}>
            <td>
              {admin ? (
                <Link
                  className="inventory-link"
                  href={`/admin/inventory/resources/${s.resource.id}`}
                >
                  {s.resource.name}
                </Link>
              ) : (
                <strong>{s.resource.name}</strong>
              )}
              <small>
                {s.resource.sku} · {s.resource.category.name}
              </small>
            </td>
            <td>
              {admin ? (
                <Link
                  className="inventory-link"
                  href={`/admin/inventory/locations/${s.location.id}`}
                >
                  {s.location.name}
                </Link>
              ) : (
                s.location.name
              )}
              <small>
                {s.location.district}, {s.location.state}
              </small>
            </td>
            <td>
              {s.batch?.batchNumber ?? "Unbatched"}
              {s.batch?.expiryDate && (
                <small>
                  Expires {s.batch.expiryDate.toISOString().slice(0, 10)}
                </small>
              )}
            </td>
            <td>
              <StockQuantity quantity={s.usableQty} unit={s.unit} />
            </td>
            <td>
              <StockQuantity quantity={s.reservedQty} unit={s.unit} />
            </td>
            <td>
              <StockQuantity quantity={s.maintenanceQty} unit={s.unit} />
            </td>
            <td>
              <StockQuantity quantity={s.unusableQty} unit={s.unit} />
            </td>
            <td>
              <span
                className={`status-badge ${status === "Available" ? "active" : "inactive"}`}
              >
                <span />
                {status}
              </span>
            </td>
            {admin &&
              [
                s.inTransitQty,
                s.deliveredQty,
                s.unresolvedQty,
                s.quarantinedQty,
              ].map((quantity, index) => (
                <td key={index}>
                  <StockQuantity quantity={quantity ?? 0} unit={s.unit} />
                </td>
              ))}
            {admin && (
              <td>
                <div className="inventory-actions">
                  {active && !s.expired && <StockAdjustmentDialog target={s} />}
                  {active &&
                    ((s.recordedAvailableQty ?? 0) > 0 ||
                      (s.recordedMaintenanceQty ?? 0) > 0) && (
                      <MaintenanceDialog target={s} />
                    )}
                </div>
              </td>
            )}
          </tr>
        );
      })}
    </InventoryTable>
  );
}

export function dateTime(date: Date) {
  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

export function TransactionTable({
  transactions,
}: {
  transactions: Transaction[];
}) {
  if (!transactions.length)
    return (
      <EmptyState
        icon={Boxes}
        title="No stock movements"
        description="Ledger entries appear when an administrator posts stock changes."
      />
    );
  return (
    <InventoryTable
      caption="Inventory transaction ledger"
      columns={[
        "Movement",
        "Resource",
        "Location",
        "Quantity",
        "Recorded by",
        "Time",
      ]}
    >
      {transactions.map((t) => (
        <tr key={t.id}>
          <td>
            <Link
              className="inventory-link"
              href={`/admin/inventory/transactions/${t.id}`}
            >
              {transactionLabels[t.transactionType]}
            </Link>
            {t.disposition && (
              <small>
                {t.disposition === "DAMAGED" ? "Damaged" : "Expired"}
              </small>
            )}
          </td>
          <td>
            {t.resource.name}
            <small>{t.resource.sku}</small>
          </td>
          <td>
            {t.location.name}
            {t.batch && <small>Batch {t.batch.batchNumber}</small>}
          </td>
          <td>
            <StockQuantity quantity={t.quantity} unit={t.unit} />
          </td>
          <td>{t.performedBy.name}</td>
          <td>
            <time dateTime={t.createdAt.toISOString()}>
              {dateTime(t.createdAt)}
            </time>
          </td>
        </tr>
      ))}
    </InventoryTable>
  );
}

export function InventorySummaryCards({
  summary,
  lowStockHref,
}: {
  summary: Summary;
  lowStockHref?: string;
}) {
  const metrics = [
    { label: "Resource types", value: summary.totalResources },
    { label: "Inventory locations", value: summary.totalLocations },
    { label: "Low-stock resource types", value: summary.lowStockResources },
  ];
  return (
    <div className="inventory-overview-cards">
      {metrics.map(({ label, value }) => (
        <article className="stat-card" key={label}>
          <div className="stat-top">{label}</div>
          <strong className="stat-value">
            {value.toLocaleString("en-IN")}
          </strong>
          {label.startsWith("Low-stock") && (
            <p>5 units or fewer across active locations.</p>
          )}
        </article>
      ))}
      {lowStockHref && (
        <Link className="inventory-link" href={lowStockHref}>
          View low-stock balances
        </Link>
      )}
    </div>
  );
}

export function DistributionTable({
  rows,
  label,
}: {
  rows: Summary["byUnit"];
  label: string;
}) {
  if (!rows.length)
    return (
      <EmptyState
        icon={Boxes}
        title="No stock recorded"
        description="Quantities appear after stock is recorded."
      />
    );
  return (
    <InventoryTable
      caption={label}
      columns={[label, "Usable", "Reserved", "Maintenance", "Unusable"]}
    >
      {rows.map((row) => (
        <tr key={`${row.id}/${row.unit}`}>
          <td>
            <strong>
              {label === "Unit" ? unitLabels[row.unit] : row.name}
            </strong>
            {label !== "Unit" && <small>{unitLabels[row.unit]}</small>}
          </td>
          <td>
            <StockQuantity quantity={row.usableQty} unit={row.unit} />
          </td>
          <td>
            <StockQuantity quantity={row.reservedQty} unit={row.unit} />
          </td>
          <td>
            <StockQuantity quantity={row.maintenanceQty} unit={row.unit} />
          </td>
          <td>
            <StockQuantity quantity={row.unusableQty} unit={row.unit} />
          </td>
        </tr>
      ))}
    </InventoryTable>
  );
}
