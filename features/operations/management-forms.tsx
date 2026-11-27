"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import type {
  ResourceUnit,
  OperationPriority,
  OperationStatus,
  OrganizationType,
  TeamStatus,
} from "@prisma/client";
import { Button } from "@/components/ui/button";
import { quantityScale, unitLabels } from "@/lib/inventory-quantity";
import {
  choices,
  operationLabels,
  organizationLabels,
  priorityLabels,
} from "./labels";
import {
  ConfirmDialog,
  EditDialog,
  Feedback,
  FormField,
  useOperationWrite,
  type Option,
} from "./form-controls";

const blank = (name: string) => ({ id: "", name });

type Team = {
  id: string;
  name: string;
  code: string;
  organizationType: OrganizationType;
  operationalStatus: TeamStatus;
  isActive: boolean;
  baseLocation: string | null;
  contactPerson?: string | null;
  contactPhone?: string | null;
};

export function RescueTeamForm({ team }: { team?: Team }) {
  const form = useForm({
    defaultValues: {
      name: team?.name ?? "",
      code: team?.code ?? "",
      organizationType: team?.organizationType ?? "OTHER",
      contactPerson: team?.contactPerson ?? "",
      contactPhone: team?.contactPhone ?? "",
      baseLocation: team?.baseLocation ?? "",
      operationalStatus:
        team?.operationalStatus === "UNAVAILABLE" ? "UNAVAILABLE" : "AVAILABLE",
      isActive: team?.isActive ?? true,
    },
  });
  const writer = useOperationWrite({
    endpoint: team ? `/api/rescue-teams/${team.id}` : "/api/rescue-teams",
    method: team ? "PATCH" : "POST",
    redirect: team ? undefined : (id) => `/admin/rescue-teams/${id}`,
  });
  const [pending, setPending] = useState<object | null>(null);
  const assigned = team?.operationalStatus === "ASSIGNED";
  return (
    <>
      <form
        className="inventory-form"
        onSubmit={form.handleSubmit(async (values) => {
          const { operationalStatus, ...metadata } = values;
          const body = {
            ...metadata,
            contactPerson: values.contactPerson || null,
            contactPhone: values.contactPhone || null,
            baseLocation: values.baseLocation || null,
            ...(assigned ? {} : { operationalStatus }),
          };
          if (team?.isActive && !values.isActive) setPending(body);
          else await writer.save(body);
        })}
      >
        <fieldset className="inventory-form-grid" disabled={writer.busy}>
          <FormField
            label="Team name"
            required
            minLength={2}
            maxLength={100}
            {...form.register("name")}
          />
          <FormField
            label="Team code"
            required
            minLength={2}
            maxLength={40}
            {...form.register("code")}
          />
          <FormField
            label="Organization type"
            options={choices(organizationLabels)}
            {...form.register("organizationType")}
          />
          <FormField
            label="Base location"
            maxLength={120}
            {...form.register("baseLocation")}
          />
          <FormField
            label="Contact person"
            maxLength={120}
            {...form.register("contactPerson")}
          />
          <FormField
            label="Contact phone"
            type="tel"
            maxLength={31}
            {...form.register("contactPhone")}
          />
          {assigned ? (
            <p className="inventory-muted">
              Availability follows the team’s active operation assignment.
            </p>
          ) : (
            <FormField
              label="Availability"
              options={choices({
                AVAILABLE: "Available",
                UNAVAILABLE: "Unavailable",
              })}
              {...form.register("operationalStatus")}
            />
          )}
          <label className="checkbox-label">
            <input type="checkbox" {...form.register("isActive")} /> Active team
          </label>
        </fieldset>
        <Feedback {...writer.feedback} />
        <Button type="submit" disabled={writer.busy}>
          {team ? "Save team" : "Create team"}
        </Button>
      </form>
      <ConfirmDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Deactivate rescue team"
        description="This removes the team from new assignments. Its operation and allocation history stays available."
        confirmLabel="Deactivate team"
        busy={writer.busy}
        onConfirm={async () => {
          if (pending) {
            await writer.save(pending);
            setPending(null);
          }
        }}
      />
    </>
  );
}

type Operation = {
  id: string;
  title: string;
  description: string;
  priority: OperationPriority;
  status: OperationStatus;
};
export function OperationForm({
  operation,
  areas = [],
}: {
  operation?: Operation;
  areas?: Option[];
}) {
  const form = useForm({
    defaultValues: {
      title: operation?.title ?? "",
      description: operation?.description ?? "",
      priority: operation?.priority ?? "MEDIUM",
      status: operation?.status ?? "PLANNED",
      areaId: "",
    },
  });
  const writer = useOperationWrite({
    endpoint: operation ? `/api/operations/${operation.id}` : "/api/operations",
    method: operation ? "PATCH" : "POST",
    redirect: operation ? undefined : (id) => `/authority/operations/${id}`,
  });
  const [pending, setPending] = useState<object | null>(null);
  return (
    <>
      <form
        className="inventory-form"
        onSubmit={form.handleSubmit(async ({ areaId, status, ...data }) => {
          const body = operation ? { ...data, status } : { ...data, areaId };
          if (operation && (status === "COMPLETED" || status === "CANCELLED"))
            setPending(body);
          else await writer.save(body);
        })}
      >
        <fieldset className="inventory-form-grid" disabled={writer.busy}>
          <FormField
            label="Operation title"
            required
            minLength={3}
            maxLength={120}
            {...form.register("title")}
          />
          <FormField
            label="Priority"
            options={choices(priorityLabels)}
            {...form.register("priority")}
          />
          {operation ? (
            <FormField
              label="Operational status"
              options={choices(operationLabels)}
              {...form.register("status")}
            />
          ) : (
            <FormField
              label="Affected area"
              options={[blank("Choose an area"), ...areas]}
              required
              {...form.register("areaId")}
            />
          )}
          <div className="inventory-wide">
            <FormField
              label="Operational description"
              multiline
              minLength={8}
              maxLength={1500}
              required
              {...form.register("description")}
            />
          </div>
        </fieldset>
        <Feedback {...writer.feedback} />
        <Button type="submit" disabled={writer.busy}>
          {operation ? "Save operation" : "Create operation"}
        </Button>
      </form>
      <ConfirmDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Close rescue operation"
        description="All reservations must be released first. Closing ends the operation’s team assignments."
        confirmLabel="Close operation"
        busy={writer.busy}
        onConfirm={async () => {
          if (pending) {
            await writer.save(pending);
            setPending(null);
          }
        }}
      />
    </>
  );
}

type ResourceChoice = Option & { unit: ResourceUnit };
type Request = {
  id: string;
  resourceId: string;
  requestedQty: number;
  fulfilledQty: number;
  dispatchedQty?: number | null;
  notes: string;
  resource: ResourceChoice;
};

export function ResourceRequestForm({
  operationId,
  resources = [],
  request,
}: {
  operationId: string;
  resources?: ResourceChoice[];
  request?: Request;
}) {
  const [resourceId, setResourceId] = useState(request?.resourceId ?? "");
  const resource =
    request?.resource ?? resources.find((item) => item.id === resourceId);
  const writer = useOperationWrite({
    endpoint: request
      ? `/api/resource-requests/${request.id}`
      : `/api/operations/${operationId}/requests`,
    method: request ? "PATCH" : "POST",
    success: request ? "Request updated." : "Resource request recorded.",
  });
  return (
    <form
      className="inventory-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const body = {
          requestedQty: fields.get("quantity"),
          notes: fields.get("notes"),
          ...(request ? {} : { resourceId }),
        };
        if ((await writer.save(body)) && !request) {
          const form = event.target as HTMLFormElement;
          form.reset();
          setResourceId("");
        }
      }}
    >
      <fieldset className="inventory-form-grid" disabled={writer.busy}>
        {!request && (
          <FormField
            name="resourceId"
            label="Resource"
            options={[blank("Choose a resource"), ...resources]}
            required
            value={resourceId}
            onChange={(event) => setResourceId(event.target.value)}
          />
        )}
        <FormField
          name="quantity"
          label="Requested quantity"
          inputMode="decimal"
          required
          maxLength={14}
          defaultValue={
            request
              ? String(
                  request.requestedQty / quantityScale(request.resource.unit),
                )
              : undefined
          }
          hint={resource ? `Use ${unitLabels[resource.unit]}.` : undefined}
        />
        <div className="inventory-wide">
          <FormField
            name="notes"
            label="Request notes"
            multiline
            maxLength={1500}
            defaultValue={request?.notes}
          />
        </div>
      </fieldset>
      <Feedback {...writer.feedback} />
      <Button type="submit" disabled={writer.busy}>
        {request ? "Save request" : "Add request"}
      </Button>
    </form>
  );
}

export function RequestActions({
  operationId,
  request,
}: {
  operationId: string;
  request: Request;
}) {
  const writer = useOperationWrite({
    endpoint: `/api/resource-requests/${request.id}`,
    method: "PATCH",
    success: "Request cancelled.",
  });
  const [open, setOpen] = useState(false);
  return (
    <div className="inventory-actions">
      <EditDialog
        label="Edit request"
        title="Edit resource request"
        description={request.resource.name}
      >
        <ResourceRequestForm operationId={operationId} request={request} />
      </EditDialog>
      {request.fulfilledQty === 0 && !request.dispatchedQty && (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Cancel request
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cancel resource request"
        description="This removes the request from outstanding operational needs."
        confirmLabel="Cancel request"
        busy={writer.busy}
        onConfirm={async () => {
          await writer.save({ status: "CANCELLED" });
          setOpen(false);
        }}
      />
      <Feedback {...writer.feedback} />
    </div>
  );
}

export function AssignTeamForm({
  operationId,
  teams,
}: {
  operationId: string;
  teams: Option[];
}) {
  const [team, setTeam] = useState("");
  const writer = useOperationWrite({
    endpoint: `/api/operations/${operationId}/teams`,
    success: "Team assignment recorded.",
  });
  return (
    <form
      className="inventory-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await writer.save({ rescueTeamId: team })) setTeam("");
      }}
    >
      <FormField
        label="Rescue team"
        value={team}
        required
        options={[blank("Choose an available team"), ...teams]}
        onChange={(event) => setTeam(event.target.value)}
      />
      <Feedback {...writer.feedback} />
      <Button type="submit" disabled={writer.busy || !teams.length}>
        Assign team
      </Button>
    </form>
  );
}

export function EndTeamAssignment({
  operationId,
  team,
}: {
  operationId: string;
  team: Option;
}) {
  const [open, setOpen] = useState(false);
  const writer = useOperationWrite({
    endpoint: `/api/operations/${operationId}/teams`,
    success: "Team assignment ended.",
  });
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        End assignment
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="End team assignment"
        description={`Release ${team.name} from this operation after its reservations have been resolved.`}
        confirmLabel="End assignment"
        busy={writer.busy}
        onConfirm={async () => {
          await writer.save({ rescueTeamId: team.id, action: "UNASSIGN" });
          setOpen(false);
        }}
      />
      <Feedback {...writer.feedback} />
    </>
  );
}
