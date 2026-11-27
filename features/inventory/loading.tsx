export default function InventoryLoading() {
  return (
    <div className="inventory-workspace animate-pulse" role="status">
      <span className="sr-only">Loading inventory…</span>
      <div className="inventory-skeleton h-8 w-52" aria-hidden="true" />
      <div className="inventory-overview-cards" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <div key={index} className="inventory-skeleton h-24" />
        ))}
      </div>
      <div className="inventory-skeleton h-64" aria-hidden="true" />
    </div>
  );
}
