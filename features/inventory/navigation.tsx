"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sections = [
  ["Overview", ""],
  ["Resources", "/resources"],
  ["Categories", "/categories"],
  ["Locations", "/locations"],
  ["Stock management", "/stock"],
  ["Transactions", "/transactions"],
];

export function InventoryNavigation() {
  const pathname = usePathname();
  return (
    <nav className="inventory-nav" aria-label="Inventory navigation">
      {sections.map(([label, path]) => {
        const href = `/admin/inventory${path}`;
        const current =
          pathname === href || Boolean(path && pathname.startsWith(`${href}/`));
        return (
          <Link
            href={href}
            key={href}
            aria-current={current ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
