export default function OperationsLoading() {
  return (
    <div className="inventory-workspace animate-pulse" role="status">
      <span className="sr-only">Loading rescue workspace…</span>
      <div className="inventory-skeleton h-8 w-52" aria-hidden="true" />
      <div className="inventory-skeleton h-28" aria-hidden="true" />
      <div className="inventory-skeleton h-64" aria-hidden="true" />
    </div>
  );
}
