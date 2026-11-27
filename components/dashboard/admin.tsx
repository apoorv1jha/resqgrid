import {
  Users,
  UserCheck,
  Shield,
  MapPin,
  Package,
  Truck,
  FileBarChart,
  ClipboardList,
  LifeBuoy,
  Radar,
  TriangleAlert,
} from "lucide-react";
import { WorkspaceActions } from "@/components/dashboard/workspace-actions";
import { DemandMapPanel } from "@/components/dashboard/demand-map-panel";
import { prisma } from "@/lib/prisma";
import { dashboardUser } from "@/lib/permissions";
import { listUsers } from "@/services/users";
import { paginationSchema } from "@/validators/users";
import { UserManagement } from "@/features/users/user-management";
import { WorkspaceHero } from "@/components/dashboard/workspace-hero";
import { dashboardRescueMapData } from "@/services/rescue-demand";
export async function AdminDashboard({
  params,
  management = false,
}: {
  params: Record<string, string | string[] | undefined>;
  management?: boolean;
}) {
  const user = await dashboardUser("ADMIN");
  const parsed = paginationSchema.safeParse(params);
  const filters = parsed.success ? parsed.data : paginationSchema.parse({});
  const [{ users, meta }, total, active, authorities, officers] =
    await Promise.all([
      listUsers(user, filters),
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.count({ where: { role: "AUTHORITY" } }),
      prisma.user.count({ where: { role: "GROUND_OFFICER" } }),
    ]);
  const demandMapPromise = management
    ? Promise.resolve(null)
    : dashboardRescueMapData(user);
  const [
    activeRequests,
    priorityClusters,
    openOperations,
    availableTeams,
    demandMap,
  ] =
    await Promise.all([
      prisma.citizenRescueRequest.count({
        where: {
          status: {
            in: ["SUBMITTED", "CLUSTERED", "TEAM_ASSIGNED", "RESCUE_IN_PROGRESS"],
          },
        },
      }),
      prisma.rescueCluster.count({
        where: { status: { not: "RESOLVED" }, priorityScore: { gte: 75 } },
      }),
      prisma.rescueOperation.count({
        where: { status: { in: ["PLANNED", "ACTIVE", "ON_HOLD"] } },
      }),
      prisma.rescueTeam.count({
        where: { isActive: true, operationalStatus: "AVAILABLE" },
      }),
      demandMapPromise,
    ]);
  const userStats = [
    {
      label: "Total users",
      value: total,
      icon: Users,
      color: "blue",
      note: "Across all operational roles",
    },
    {
      label: "Active users",
      value: active,
      icon: UserCheck,
      color: "teal",
      note: "Authorized to access the platform",
    },
    {
      label: "Authorities",
      value: authorities,
      icon: Shield,
      color: "purple",
      note: "Coordinating emergency response",
    },
    {
      label: "Ground officers",
      value: officers,
      icon: MapPin,
      color: "orange",
      note: "Supporting operations in the field",
    },
  ];
  const responseStats = [
    {
      label: "Active SOS requests",
      value: activeRequests,
      icon: Radar,
      color: "blue",
      note: "Requests awaiting or under rescue",
    },
    {
      label: "Priority clusters",
      value: priorityClusters,
      icon: TriangleAlert,
      color: "orange",
      note: "Open zones with highest urgency",
    },
    {
      label: "Open operations",
      value: openOperations,
      icon: ClipboardList,
      color: "purple",
      note: "Planned, active, or paused response",
    },
    {
      label: "Available teams",
      value: availableTeams,
      icon: LifeBuoy,
      color: "teal",
      note: "Units ready for deployment",
    },
  ];
  const stats = management ? userStats : responseStats;
  return (
    <>
      {params.access === "denied" && (
        <div role="alert" className="error-banner">
          Access denied. That workspace belongs to another role.
        </div>
      )}
      <WorkspaceHero
        eyebrow={management ? "Platform access" : "Administration · Response"}
        title={management ? "User management" : "Emergency operations"}
        description={
          management
            ? "Manage accounts and operational access."
            : "Review rescue demand, team readiness, and active response plans."
        }
        roleBadge="System Admin"
        liveLabel={management ? "Access Control" : "Oversight Active"}
        metrics={
          management
            ? [
                { label: "Total Users", value: total },
                { label: "Active", value: active },
              ]
            : [
                { label: "Open SOS", value: activeRequests },
                { label: "Open Ops", value: openOperations },
                { label: "Teams Ready", value: availableTeams },
              ]
        }
      />
      {demandMap && <DemandMapPanel role="ADMIN" {...demandMap} />}
      <div className="stats-grid response-stats">
        {stats.map(({ label, value, icon: Icon, color, note }) => (
          <div className="stat-card" key={label}>
            <div className="stat-top">
              <span>{label}</span>
              <div className={`stat-icon ${color}`}>
                <Icon size={19} />
              </div>
            </div>
            <strong className="stat-value">
              {value.toLocaleString("en-IN")}
            </strong>
            <p>{note}</p>
          </div>
        ))}
      </div>
      {!management && (
        <WorkspaceActions
          title="Response control"
          actions={[
            {
              href: "/admin/rescue-demand",
              title: "Rescue demand",
              description:
                "Review public SOS clusters and identify the highest-need areas.",
              icon: Radar,
            },
            {
              href: "/admin/rescue-teams",
              title: "Response teams",
              description: "Check team availability and operational readiness.",
              icon: LifeBuoy,
            },
            {
              href: "/admin/inventory",
              title: "Inventory overview",
              description: "Monitor stock condition and inventory movements.",
              icon: Package,
            },
            {
              href: "/admin/dispatches",
              title: "Dispatch records",
              description:
                "Review handovers and field delivery verification.",
              icon: Truck,
            },
            {
              href: "/admin/users",
              title: "User management",
              description: "Manage accounts and operational access.",
              icon: Users,
            },
            {
              href: "/admin/audit",
              title: "Audit activity",
              description: "Inspect recorded changes across the platform.",
              icon: FileBarChart,
            },
          ]}
        />
      )}
      <UserManagement
        key={`${filters.search}:${filters.role ?? ""}`}
        initialUsers={users.map((u) => ({
          ...u,
          createdAt: u.createdAt.toISOString(),
        }))}
        meta={meta}
        currentUserId={user.id}
        filters={{ search: filters.search, role: filters.role ?? "" }}
      />
    </>
  );
}
