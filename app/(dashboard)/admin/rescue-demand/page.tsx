import { dashboardUser } from "@/lib/permissions";
import { operatorRescueDemandData } from "@/services/rescue-demand";
import { OperatorRescueConsole } from "@/features/rescue-demand/operator-console";
import { WorkspaceHero } from "@/components/dashboard/workspace-hero";

export const dynamic = "force-dynamic";

export default async function AdminRescueDemandPage() {
  const actor = await dashboardUser("ADMIN");
  const data = await operatorRescueDemandData(actor);
  const serialized = JSON.parse(JSON.stringify(data));

  return (
    <div className="inventory-workspace">
      <WorkspaceHero
        compact
        eyebrow="ADMINISTRATIVE OVERSIGHT"
        title="Citizen Rescue Demand & Cluster Overview"
        description="Read-only geospatial view of active citizen rescue requests, demand clusters, and depot coverage."
        roleBadge="Admin Oversight"
        liveLabel="Monitor Active"
        metrics={[
          { label: "Clusters", value: data.clusters.length },
          { label: "SOS Calls", value: data.requests.length },
        ]}
      />
      <OperatorRescueConsole initialData={serialized} role="ADMIN" />
    </div>
  );
}
