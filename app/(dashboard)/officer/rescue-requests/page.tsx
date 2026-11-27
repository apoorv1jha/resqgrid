import { dashboardUser } from "@/lib/permissions";
import { operatorRescueDemandData } from "@/services/rescue-demand";
import { OperatorRescueConsole } from "@/features/rescue-demand/operator-console";
import { WorkspaceHero } from "@/components/dashboard/workspace-hero";

export const dynamic = "force-dynamic";

export default async function OfficerRescueRequestsPage() {
  const actor = await dashboardUser("GROUND_OFFICER");
  const data = await operatorRescueDemandData(actor);
  const serialized = JSON.parse(JSON.stringify(data));

  return (
    <div className="inventory-workspace">
      <WorkspaceHero
        compact
        eyebrow="FIELD RESCUE REQUESTS"
        title="Assigned Area SOS Requests"
        description="View clustered citizen rescue requests in your assigned sectors and record field rescue progress."
        roleBadge="Field Sector"
        liveLabel="Field Telemetry"
        metrics={[
          { label: "Clusters", value: data.clusters.length },
          { label: "SOS Calls", value: data.requests.length },
        ]}
      />
      <OperatorRescueConsole initialData={serialized} role="GROUND_OFFICER" />
    </div>
  );
}
