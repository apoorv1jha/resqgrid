import {
  ClipboardList,
  LifeBuoy,
  PackageCheck,
  Radar,
  Truck,
  TriangleAlert,
} from "lucide-react";
import { WorkspaceActions } from "@/components/dashboard/workspace-actions";
import { DemandMapPanel } from "@/components/dashboard/demand-map-panel";
import { dashboardUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { dashboardRescueMapData } from "@/services/rescue-demand";
import { WorkspaceHero } from "@/components/dashboard/workspace-hero";

export default async function Authority({
  searchParams,
}: {
  searchParams: Promise<{ access?: string }>;
}) {
  const actor = await dashboardUser("AUTHORITY");
  const { access } = await searchParams;
  const [
    openRequests,
    openClusters,
    criticalClusters,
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
      prisma.rescueCluster.count({ where: { status: { not: "RESOLVED" } } }),
      prisma.rescueCluster.count({
        where: { status: { not: "RESOLVED" }, priorityScore: { gte: 75 } },
      }),
      prisma.rescueTeam.count({
        where: { isActive: true, operationalStatus: "AVAILABLE" },
      }),
      dashboardRescueMapData(actor),
    ]);

  return (
    <>
      {access === "denied" && (
        <p role="alert" className="error-banner">
          Access denied. That workspace belongs to another role.
        </p>
      )}
      <WorkspaceHero
        eyebrow="Authority · Operations"
        title="Rescue coordination"
        description="Monitor citizen rescue demand, plan area operations, reserve depot stock, and track field deliveries."
        roleBadge="Authority Command"
        liveLabel="Command Active"
        metrics={[
          { label: "Open SOS", value: openRequests },
          { label: "Critical (75+)", value: criticalClusters },
          { label: "Ready Teams", value: availableTeams },
        ]}
      />
      <DemandMapPanel role="AUTHORITY" {...demandMap} />

      <div className="stats-grid response-stats">
        <div className="stat-card">
          <div className="stat-top">
            <span>Active SOS requests</span>
            <span className="stat-icon">
              <Radar size={18} />
            </span>
          </div>
          <strong className="stat-value">{openRequests}</strong>
          <p>Citizen requests awaiting or under rescue</p>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Open demand clusters</span>
            <span className="stat-icon">
              <ClipboardList size={18} />
            </span>
          </div>
          <strong className="stat-value">{openClusters}</strong>
          <p>Geospatial groups prioritized by need</p>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Critical clusters (75+)</span>
            <span className="stat-icon">
              <TriangleAlert size={18} />
            </span>
          </div>
          <strong className="stat-value">{criticalClusters}</strong>
          <p>Highest urgency life-safety zones</p>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Available teams</span>
            <span className="stat-icon">
              <LifeBuoy size={18} />
            </span>
          </div>
          <strong className="stat-value">{availableTeams}</strong>
          <p>Units ready for immediate mobilization</p>
        </div>
      </div>

      <WorkspaceActions
        title="Planning & Demand Triage"
        actions={[
          {
            href: "/authority/rescue-demand",
            title: "Rescue demand map & planner",
            description:
              "Inspect spatial SOS clusters, match nearest depots/teams, and launch operations.",
            icon: Radar,
          },
          {
            href: "/authority/operations",
            title: "Rescue operations",
            description:
              "Manage area plans, priorities, and resource requests.",
            icon: ClipboardList,
          },
          {
            href: "/authority/allocations",
            title: "Resource allocations",
            description: "Reserve stock and review allocation history.",
            icon: PackageCheck,
          },
          {
            href: "/authority/rescue-teams",
            title: "Rescue teams",
            description: "Check team availability and coordination contacts.",
            icon: LifeBuoy,
          },
        ]}
      />
      <WorkspaceActions
        title="Delivery oversight"
        actions={[
          {
            href: "/authority/deliveries",
            title: "Delivery overview",
            description: "Track recorded handovers and field receipts.",
            icon: Truck,
          },
          {
            href: "/authority/discrepancies",
            title: "Discrepancies",
            description: "Review shortages, damage, and excess received.",
            icon: TriangleAlert,
          },
        ]}
      />
    </>
  );
}
