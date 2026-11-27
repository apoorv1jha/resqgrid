import { dashboardUser } from "@/lib/permissions";
import { operatorRescueDemandData } from "@/services/rescue-demand";
import { OperatorRescueConsole } from "@/features/rescue-demand/operator-console";
import { WorkspaceHero } from "@/components/dashboard/workspace-hero";

export const dynamic = "force-dynamic";

export default async function AuthorityRescueDemandPage() {
  const actor = await dashboardUser("AUTHORITY");
  const data = await operatorRescueDemandData(actor);
  const serialized = JSON.parse(JSON.stringify(data));

  return (
    <div className="inventory-workspace">
      <WorkspaceHero
        compact
        eyebrow="RESCUE DEMAND & DISPATCH PLANNING"
        title="Clustered SOS Demand & Deployment Planner"
        description="Cluster nearby citizen rescue calls, evaluate weighted priority scores, match nearest rescue teams and depot stock, and launch operations."
        roleBadge="Authority Dispatch"
        liveLabel="Clustering Active"
        metrics={[
          { label: "Clusters", value: data.clusters.length },
          { label: "SOS Calls", value: data.requests.length },
          { label: "Teams", value: data.teams.length },
        ]}
      />
      <OperatorRescueConsole initialData={serialized} role="AUTHORITY" />
    </div>
  );
}
