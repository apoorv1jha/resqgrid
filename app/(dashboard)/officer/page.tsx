import { WorkspaceActions } from "@/components/dashboard/workspace-actions";
import { DemandMapPanel } from "@/components/dashboard/demand-map-panel";
import {
  MapPin,
  ClipboardList,
  Truck,
  PackageCheck,
  ShieldCheck,
  CalendarDays,
  UserRound,
  Radar,
  TriangleAlert,
} from "lucide-react";
import { dashboardUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/shared";
import { WorkspaceHero } from "@/components/dashboard/workspace-hero";
import { dashboardRescueMapData } from "@/services/rescue-demand";
export default async function Officer({
  searchParams,
}: {
  searchParams: Promise<{ access?: string }>;
}) {
  const user = await dashboardUser("GROUND_OFFICER");
  const params = await searchParams;
  const assignments = await prisma.fieldAssignment.findMany({
    where: { officerId: user.id },
    include: { area: true, assignedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  const areaIds = assignments.map((assignment) => assignment.areaId);
  const [
    activeRequests,
    criticalRequests,
    openClusters,
    inTransit,
    demandMap,
  ] =
    await Promise.all([
      prisma.citizenRescueRequest.count({
        where: {
          areaId: { in: areaIds },
          status: {
            in: ["SUBMITTED", "CLUSTERED", "TEAM_ASSIGNED", "RESCUE_IN_PROGRESS"],
          },
        },
      }),
      prisma.citizenRescueRequest.count({
        where: {
          areaId: { in: areaIds },
          urgency: "CRITICAL",
          status: {
            in: ["SUBMITTED", "CLUSTERED", "TEAM_ASSIGNED", "RESCUE_IN_PROGRESS"],
          },
        },
      }),
      prisma.rescueCluster.count({
        where: { areaId: { in: areaIds }, status: { not: "RESOLVED" } },
      }),
      prisma.dispatch.count({
        where: {
          destinationAreaId: { in: areaIds },
          status: { in: ["IN_TRANSIT", "PARTIALLY_VERIFIED"] },
        },
      }),
      dashboardRescueMapData(user),
    ]);
  const stats = [
    {
      label: "Active SOS requests",
      value: activeRequests,
      icon: Radar,
      color: "blue",
      note: "In your assigned areas",
    },
    {
      label: "Critical requests",
      value: criticalRequests,
      icon: TriangleAlert,
      color: "orange",
      note: "Immediate life-safety priority",
    },
    {
      label: "Open rescue clusters",
      value: openClusters,
      icon: MapPin,
      color: "purple",
      note: "Coordinated response zones",
    },
    {
      label: "Deliveries in transit",
      value: inTransit,
      icon: Truck,
      color: "teal",
      note: "Awaiting field receipt",
    },
  ];
  return (
    <>
      {params.access === "denied" && (
        <div role="alert" className="error-banner">
          Access denied. That workspace belongs to another role.
        </div>
      )}
      <WorkspaceHero
        eyebrow="Field response · Assigned areas"
        title="Field workspace"
        description="Review your assigned areas, coordinate local response, and verify deliveries at their destinations."
        roleBadge="Ground Officer"
        liveLabel="Field Active"
        metrics={[
          { label: "Assigned SOS", value: activeRequests },
          { label: "Critical", value: criticalRequests },
          { label: "In Transit", value: inTransit },
        ]}
      />
      <DemandMapPanel role="GROUND_OFFICER" {...demandMap} />
      <div className="stats-grid response-stats">
        {stats.map(({ label, value, icon: Icon, color, note }) => (
          <div className="stat-card" key={label}>
            <div className="stat-top">
              <span>{label}</span>
              <span className={`stat-icon ${color}`}>
                <Icon size={18} aria-hidden="true" />
              </span>
            </div>
            <strong className="stat-value">{value.toLocaleString("en-IN")}</strong>
            <p>{note}</p>
          </div>
        ))}
      </div>
      <WorkspaceActions
        title="Field operations"
        actions={[
          {
            href: "/officer/rescue-requests",
            title: "Assigned citizen SOS",
            description: "View local SOS clusters and update rescue progress.",
            icon: Radar,
          },
          {
            href: "/officer/deliveries",
            title: "Verify deliveries",
            description: "Review expected stock and record field receipts.",
            icon: Truck,
          },
          {
            href: "/officer/operations",
            title: "Assigned operations",
            description: "Review rescue plans and teams in your areas.",
            icon: ClipboardList,
          },
          {
            href: "/officer/allocations",
            title: "Allocated resources",
            description:
              "Check the resources allocated to assigned operations.",
            icon: PackageCheck,
          },
        ]}
      />
      <div className="officer-grid">
        <section className="panel" id="assigned-areas">
          <div className="panel-heading">
            <div>
              <h2>
                Assigned areas{" "}
                <span className="count-badge">{assignments.length}</span>
              </h2>
              <p>Your authorized geographical scope</p>
            </div>
            <MapPin size={20} />
          </div>
          {assignments.length ? (
            <div className="area-list">
              {assignments.map((a) => (
                <article className="area-card" key={a.id}>
                  <div className="area-heading">
                    <span className="stat-icon orange">
                      <MapPin size={21} />
                    </span>
                    <div>
                      <h3>{a.area.name}</h3>
                      <p>
                        {a.area.district}, {a.area.state}
                      </p>
                    </div>
                    <span className="status-badge active">
                      <span /> Assigned
                    </span>
                  </div>
                  <div className="assignment-details">
                    <span>
                      <UserRound size={14} /> Assigned by {a.assignedBy.name}
                    </span>
                    <span>
                      <CalendarDays size={14} />{" "}
                      {a.createdAt.toLocaleDateString("en-GB", {
                        timeZone: "Asia/Kolkata",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  {a.area.name.startsWith("Development ") && (
                    <p className="demo-label">
                      Development demo area · not a live operational assignment
                    </p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={MapPin}
              title="No areas assigned yet"
              description="Contact your administrator to arrange an area assignment. You can only access areas assigned to your account."
            />
          )}
        </section>
        <section className="panel officer-profile">
          <div className="profile-avatar">{user.name[0]}</div>
          <h2>{user.name}</h2>
          <p>{user.email}</p>
          <span className="role-badge badge-ground_officer">
            Ground officer
          </span>
          <div className="profile-divider" />
          <p>
            <ShieldCheck size={17} /> Access limited to assigned areas
          </p>
          <p>
            <MapPin size={17} /> {assignments.length} assigned{" "}
            {assignments.length === 1 ? "area" : "areas"}
          </p>
        </section>
      </div>
    </>
  );
}
