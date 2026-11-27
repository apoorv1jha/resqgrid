"use client";

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { ResourceUnit } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { formatQuantity, unitLabels } from "@/lib/inventory-quantity";
import {
  ConfirmDialog,
  EditDialog,
  Feedback,
  FormField,
  useOperationWrite,
  type Option,
} from "@/features/operations/form-controls";

type Detail = {
  id: string;
  operation: { areaId: string };
  rescueTeam: Option;
  items: {
    id: string;
    dispatchableQty: number;
    resource: { name: string; unit: ResourceUnit };
    inventoryLocation: { name: string };
  }[];
};
type Plan = {
  allocationId: string;
  destinationAreaId: string;
  coordinationNotes: string;
  quantities: Record<string, string>;
};

export function DispatchForm({
  allocations,
  areas,
  initialAllocation,
}: {
  allocations: Option[];
  areas: Option[];
  initialAllocation?: string;
}) {
  const form = useForm<Plan>({
    defaultValues: {
      allocationId: initialAllocation ?? "",
      destinationAreaId: "",
      coordinationNotes: "",
      quantities: {},
    },
  });
  const allocationId = useWatch({
    control: form.control,
    name: "allocationId",
  });
  const [result, setResult] = useState<{
    id: string;
    detail?: Detail;
    error?: string;
  } | null>(null);
  const [review, setReview] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const { setValue } = form;
  const writer = useOperationWrite({
    endpoint: "/api/dispatches",
    idempotent: true,
    success: "Dispatch prepared.",
    redirect: (id) => `/authority/dispatches/${id}`,
  });
  useEffect(() => {
    if (!allocationId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/allocations/${allocationId}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const json = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(json.error?.message);
        setResult({ id: allocationId, detail: json.data });
        setValue("destinationAreaId", json.data.operation.areaId);
      } catch {
        if (!controller.signal.aborted)
          setResult({
            id: allocationId,
            error: "Couldn’t load the allocation. Pick it again to retry.",
          });
      }
    })();
    return () => controller.abort();
  }, [allocationId, setValue]);
  const active = result?.id === allocationId ? result : null;
  const items =
    active?.detail?.items.filter((row) => row.dispatchableQty > 0) ?? [];
  return (
    <form
      className="inventory-form allocation-wizard"
      onSubmit={form.handleSubmit(async (plan) => {
        setError("");
        if (!review) {
          if (!items.some((row) => plan.quantities[row.id]?.trim())) {
            setError("Enter a dispatch quantity for at least one line.");
            return;
          }
          setReview(plan);
          return;
        }
        await writer.save({
          allocationId: review.allocationId,
          destinationAreaId: review.destinationAreaId,
          rescueTeamId: active?.detail?.rescueTeam.id,
          coordinationNotes: review.coordinationNotes,
          items: items
            .filter((row) => review.quantities[row.id]?.trim())
            .map((row) => ({
              allocationItemId: row.id,
              quantity: review.quantities[row.id],
            })),
        });
      })}
    >
      {review ? (
        <section className="allocation-line" aria-label="Dispatch review">
          <h2>Review dispatch</h2>
          <p>
            {active?.detail?.rescueTeam.name} ·{" "}
            {areas.find((area) => area.id === review.destinationAreaId)?.name}
          </p>
          <ul>
            {items
              .filter((row) => review.quantities[row.id]?.trim())
              .map((row) => (
                <li key={row.id}>
                  {row.resource.name} · {review.quantities[row.id]}{" "}
                  {unitLabels[row.resource.unit]} from{" "}
                  {row.inventoryLocation.name}
                </li>
              ))}
          </ul>
          <p className="inventory-muted">
            Stock remains reserved until handover is recorded.
          </p>
        </section>
      ) : (
        <>
          <div className="inventory-form-grid">
            <FormField
              label="Allocation"
              required
              options={[
                { id: "", name: "Choose an allocation" },
                ...allocations,
              ]}
              {...form.register("allocationId", {
                onChange: () => {
                  setValue("quantities", {});
                  setValue("destinationAreaId", "");
                },
              })}
            />
            <FormField
              label="Destination area"
              required
              options={[{ id: "", name: "Choose a destination" }, ...areas]}
              {...form.register("destinationAreaId")}
            />
          </div>
          {active?.detail && (
            <p>
              <strong>Rescue team</strong> {active.detail.rescueTeam.name}
            </p>
          )}
          {allocationId && !active && (
            <p role="status">Loading reservations…</p>
          )}
          {active?.detail && !items.length && (
            <p className="inventory-muted">
              This allocation has no uncommitted reservations.
            </p>
          )}
          <Feedback error={active?.error} />
          {items.map((row) => (
            <fieldset className="allocation-line" key={row.id}>
              <legend>{row.resource.name}</legend>
              <p className="inventory-muted">
                {row.inventoryLocation.name} ·{" "}
                {formatQuantity(row.dispatchableQty, row.resource.unit)}{" "}
                {unitLabels[row.resource.unit]} dispatchable
              </p>
              <FormField
                label={`Dispatch quantity for ${row.resource.name}`}
                inputMode="decimal"
                maxLength={14}
                {...form.register(`quantities.${row.id}`)}
              />
            </fieldset>
          ))}
          <FormField
            label="Coordination notes"
            multiline
            maxLength={1500}
            {...form.register("coordinationNotes")}
          />
        </>
      )}
      <Feedback {...writer.feedback} error={error || writer.feedback.error} />
      <div className="inventory-actions">
        {review && (
          <Button
            type="button"
            variant="outline"
            disabled={writer.busy}
            onClick={() => setReview(null)}
          >
            Edit dispatch
          </Button>
        )}
        <Button type="submit" disabled={writer.busy || !items.length}>
          {review ? "Confirm dispatch" : "Review dispatch"}
        </Button>
      </div>
    </form>
  );
}

export function DispatchAction({
  dispatchId,
  cancel,
}: {
  dispatchId: string;
  cancel?: boolean;
}) {
  const action = cancel ? "Cancel draft" : "Record handover";
  return (
    <EditDialog
      label={action}
      title={action}
      description={
        cancel
          ? "The reservation remains held for the allocation."
          : "This moves the dispatch quantities from reserved to in transit."
      }
    >
      <DispatchActionForm dispatchId={dispatchId} cancel={cancel} />
    </EditDialog>
  );
}

function DispatchActionForm({
  dispatchId,
  cancel,
}: {
  dispatchId: string;
  cancel?: boolean;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const writer = useOperationWrite({
    endpoint: `/api/dispatches/${dispatchId}/${cancel ? "cancel" : "send"}`,
    idempotent: true,
  });
  return (
    <>
      <form
        className="user-form"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(String(new FormData(event.currentTarget).get("notes")));
        }}
      >
        <FormField
          label={cancel ? "Cancellation reason" : "Handover record"}
          name="notes"
          required
          minLength={8}
          maxLength={500}
          multiline
        />
        <Feedback {...writer.feedback} />
        <Button type="submit" disabled={writer.busy}>
          {cancel ? "Review cancellation" : "Review handover"}
        </Button>
      </form>
      <ConfirmDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title={
          cancel ? "Confirm draft cancellation" : "Confirm physical handover"
        }
        description={
          cancel
            ? "This draft’s claim will be removed."
            : "Confirm that the resources were handed over and are in transit."
        }
        confirmLabel={cancel ? "Cancel draft" : "Mark in transit"}
        busy={writer.busy}
        onConfirm={async () => {
          if (pending !== null)
            await writer.save(
              cancel ? { reason: pending } : { handoverNotes: pending },
            );
          setPending(null);
        }}
      />
    </>
  );
}
