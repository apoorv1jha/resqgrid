import Link from "next/link";
import {
  LayoutDashboard,
  Users,
  Package,
  ShieldCheck,
  Truck,
  LifeBuoy,
  FileBarChart,
  TriangleAlert,
  MapPin,
  ClipboardList,
  PackageCheck,
  ChevronRight,
  Megaphone,
  Radar,
} from "lucide-react";
import type { Role } from "@prisma/client";
import { Backdrop } from "@/components/backdrop";
import { Brand } from "@/components/shared";
import {
  Logout,
  ThemeToggle,
  MobileMenu,
  WorkspaceLink,
  ScrollHeader,
} from "./controls";
import { dashboardFor, roleLabels } from "@/lib/policy";

const sections = {
  ADMIN: [
    {
      label: "Resources",
      routes: [
        ["Inventory", "inventory", Package],
        ["Rescue teams", "rescue-teams", LifeBuoy],
      ],
    },
    {
      label: "Oversight",
      routes: [
        ["Rescue demand", "rescue-demand", Radar],
        ["Allocation history", "allocations", PackageCheck],
        ["Dispatch audit", "dispatches", Truck],
        ["Audit log", "audit", FileBarChart],
      ],
    },
  ],
  AUTHORITY: [
    {
      label: "Planning",
      routes: [
        ["Rescue demand map", "rescue-demand", Radar],
        ["Rescue operations", "operations", ClipboardList],
        ["Rescue teams", "rescue-teams", LifeBuoy],
        ["Inventory", "inventory", Package],
        ["Allocations", "allocations", PackageCheck],
      ],
    },
    {
      label: "Delivery",
      routes: [
        ["Dispatches", "dispatches", Truck],
        ["Deliveries", "deliveries", Package],
        ["Discrepancies", "discrepancies", TriangleAlert],
      ],
    },
  ],
  GROUND_OFFICER: [
    {
      label: "Field operations",
      routes: [
        ["Citizen SOS queue", "rescue-requests", Radar],
        ["Deliveries", "deliveries", Truck],
        ["Rescue operations", "operations", ClipboardList],
        ["Allocations", "allocations", PackageCheck],
        ["Inventory", "inventory", Package],
      ],
    },
  ],
} as const;

export function Shell({
  user,
  children,
}: {
  user: { name: string; email: string; role: Role };
  children: React.ReactNode;
}) {
  const base = dashboardFor[user.role];
  return (
    <div className="app-shell">
      <aside className="sidebar" id="workspace-navigation">
        <Link href={base} aria-label="FloodOps home">
          <Brand />
        </Link>
        <div className="workspace-label">{roleLabels[user.role]}</div>
        <nav aria-label="Main navigation">
          <WorkspaceLink href={base} exact>
            <LayoutDashboard size={18} /> Overview
          </WorkspaceLink>
          {user.role === "ADMIN" && (
            <WorkspaceLink href="/admin/users">
              <Users size={18} /> User management
            </WorkspaceLink>
          )}
          {user.role !== "GROUND_OFFICER" && (
            <WorkspaceLink href="/public-information">
              <Megaphone size={18} /> Public information
            </WorkspaceLink>
          )}
          {user.role === "GROUND_OFFICER" && (
            <WorkspaceLink href="/officer#assigned-areas">
              <MapPin size={18} /> Assigned areas
            </WorkspaceLink>
          )}
          {sections[user.role].map(({ label, routes }) => (
            <div className="nav-group" key={label}>
              <p className="nav-label">{label}</p>
              {routes.map(([name, path, Icon]) => (
                <WorkspaceLink key={path} href={`${base}/${path}`}>
                  <Icon size={18} /> {name}
                </WorkspaceLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-profile">
            <div className="avatar" aria-hidden="true">
              {user.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join("")}
            </div>
            <div>
              <strong>{user.name}</strong>
              <span>{roleLabels[user.role]}</span>
            </div>
          </div>
          <Logout />
        </div>
      </aside>
      <div className="main-shell">
        <Backdrop className="workspace-backdrop" />
        <ScrollHeader>
          <div className="breadcrumb">
            <MobileMenu />
            <span>Workspace</span>
            <ChevronRight size={14} aria-hidden="true" />
            <strong>{roleLabels[user.role]}</strong>
          </div>
          <ThemeToggle />
        </ScrollHeader>
        <main id="main-content">{children}</main>
        <footer className="app-footer">
          <span>© {new Date().getFullYear()} FloodOps</span>
          <span>
            <ShieldCheck size={14} aria-hidden="true" /> Authorized personnel
            only
          </span>
        </footer>
      </div>
    </div>
  );
}
