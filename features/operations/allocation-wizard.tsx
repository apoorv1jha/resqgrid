"use client";

import { useEffect, useState } from "react";
import {
  useFieldArray,
  useForm,
  useWatch,
  type UseFormReturn,
} from "react-hook-form";
import { PackageCheck, Plus, X } from "lucide-react";
import type { ResourceUnit } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { formatQuantity, unitLabels } from "@/lib/inventory-quantity";
import {
  Feedback,
  FormField,
  useOperationWrite,
  type Option,
} from "./form-controls";

type Resource = Option & { sku: string; unit: ResourceUnit };
type Request = { id: string; resource: Resource; remainingQty: number };
type Stock = {
  id: string;
  resource: Resource;
  location: Option & { code: string };
  batch: { id: string; batchNumber: string; expiryDate: string | null } | null;
  usableQty: number;
};
type Line = {
  requestId: string;
  resourceId: string;
  locationId: string;
  stockId: string;
  batchId: string;
  quantity: string;
  summary: string;
};
type Plan = {
  operationId: string;
  rescueTeamId: string;
  coordinationNotes: string;
  items: Line[];
};
const blankLine: Line = {
  requestId: "",
  resourceId: "",
  locationId: "",
  stockId: "",
  batchId: "",
  quantity: "",
  summary: "",
};

function useRecords<T>(url: string | null) {
  const [result, setResult] = useState<{
    url: string;
    data: T[];
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const endpoint = url;
    async function load() {
      try {
        const data: T[] = [];
        let totalPages = 1;
        for (let page = 1; page <= totalPages; page++) {
          const response = await fetch(
            `${endpoint}${endpoint.includes("?") ? "&" : "?"}page=${page}&pageSize=100`,
            { signal: controller.signal, cache: "no-store" },
          );
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error?.message);
          data.push(...(payload.data as T[]));
          totalPages = payload.meta.totalPages;
        }
        if (!controller.signal.aborted) setResult({ url: endpoint, data });
      } catch {
        if (!controller.signal.aborted)
          setResult({
            url: endpoint,
            data: [],
            error: "Couldn’t load current options. Try selecting again.",
          });
      }
    }
    void load();
    return () => controller.abort();
  }, [url]);
  return {
    data: result?.url === url ? (result?.data ?? []) : [],
    loading: Boolean(url && result?.url !== url),
    error: result?.url === url ? result?.error : undefined,
  };
}

export function ResourceAvailabilityCard({
  stock,
  request,
}: {
  stock?: Stock;
  request?: Request;
}) {
  if (!stock) return null;
  const { unit } = stock.resource;
  return (
    <div className="inventory-review">
      <strong>
        {formatQuantity(stock.usableQty, unit)} {unitLabels[unit]} usable
      </strong>{" "}
      at {stock.location.name}
      {request && (
        <>
          {" "}
          · {formatQuantity(request.remainingQty, unit)} {unitLabels[unit]}{" "}
          still requested
        </>
      )}
      {stock.batch?.expiryDate && (
        <> · Expires {stock.batch.expiryDate.slice(0, 10)}</>
      )}
    </div>
  );
}

function AllocationLine({
  index,
  form,
  requests,
  resources,
  locations,
  canRemove,
  onRemove,
}: {
  index: number;
  form: UseFormReturn<Plan>;
  requests: Request[];
  resources: Resource[];
  locations: Option[];
  canRemove: boolean;
  onRemove: () => void;
}) {
  const prefix = `items.${index}` as const;
  const line = useWatch({ control: form.control, name: prefix });
  const { requestId, resourceId, locationId, stockId } = line;
  const request = requests.find((row) => row.id === requestId);
  const resource = resources.find((row) => row.id === resourceId);
  const { data, loading, error } = useRecords<Stock>(
    resourceId && locationId
      ? `/api/inventory/stock?resourceId=${resourceId}&locationId=${locationId}`
      : null,
  );
  const usable = data.filter((row) => row.usableQty > 0);
  const stock = usable.find((row) => row.id === stockId);
  const setLine = (fields: Partial<Line>) =>
    form.setValue(prefix, {
      ...line,
      stockId: "",
      batchId: "",
      summary: "",
      ...fields,
    });

  return (
    <fieldset className="allocation-line">
      <legend>Resource {index + 1}</legend>
      <div className="inventory-form-grid">
        <FormField
          label={`Resource request ${index + 1}`}
          options={[
            { id: "", name: "Other resource" },
            ...requests.map((row) => ({
              id: row.id,
              name: `${row.resource.name} · ${formatQuantity(row.remainingQty, row.resource.unit)} ${unitLabels[row.resource.unit]} remaining`,
            })),
          ]}
          value={requestId}
          onChange={(event) => {
            const id = event.target.value;
            setLine({
              requestId: id,
              resourceId:
                requests.find((row) => row.id === id)?.resource.id ?? "",
              locationId: "",
            });
          }}
        />
        <FormField
          label={`Resource ${index + 1}`}
          required
          disabled={Boolean(request)}
          options={[
            { id: "", name: "Choose a resource" },
            ...resources.map((item) => ({
              id: item.id,
              name: `${item.name} · ${item.sku}`,
            })),
          ]}
          value={resourceId}
          onChange={(event) =>
            setLine({ resourceId: event.target.value, locationId: "" })
          }
        />
        <FormField
          label={`Location ${index + 1}`}
          required
          options={[{ id: "", name: "Choose a location" }, ...locations]}
          value={locationId}
          onChange={(event) => setLine({ locationId: event.target.value })}
        />
        <FormField
          label={`Stock balance ${index + 1}`}
          required
          disabled={!locationId || !resourceId || loading || !usable.length}
          options={[
            {
              id: "",
              name: loading
                ? "Loading stock…"
                : usable.length
                  ? "Choose a balance"
                  : "No usable stock",
            },
            ...usable.map((row) => ({
              id: row.id,
              name: `${row.batch?.batchNumber ?? "Unbatched"} · ${formatQuantity(row.usableQty, row.resource.unit)} ${unitLabels[row.resource.unit]}`,
            })),
          ]}
          value={stockId}
          onChange={(event) => {
            const selected = usable.find(
              (row) => row.id === event.target.value,
            );
            setLine({
              stockId: selected?.id ?? "",
              batchId: selected?.batch?.id ?? "",
              summary: selected
                ? `${selected.resource.name} · ${selected.location.name} · ${selected.batch?.batchNumber ?? "Unbatched"}`
                : "",
            });
          }}
        />
        <FormField
          label={`Quantity ${index + 1}`}
          inputMode="decimal"
          required
          maxLength={14}
          hint={resource ? `Use ${unitLabels[resource.unit]}.` : undefined}
          {...form.register(`${prefix}.quantity`)}
        />
        {canRemove && (
          <Button
            className="allocation-remove"
            variant="outline"
            type="button"
            onClick={onRemove}
          >
            <X size={16} /> Remove line
          </Button>
        )}
        <div className="inventory-wide">
          <ResourceAvailabilityCard stock={stock} request={request} />
          <Feedback error={error} />
        </div>
      </div>
    </fieldset>
  );
}

export function ReservationSummary({
  plan,
  operations,
  teams,
  resources,
}: {
  plan: Plan;
  operations: Option[];
  teams: Option[];
  resources: Resource[];
}) {
  return (
    <section className="allocation-line" aria-label="Reservation review">
      <h2>Review reservation</h2>
      <p>
        {operations.find((row) => row.id === plan.operationId)?.name} ·{" "}
        {teams.find((row) => row.id === plan.rescueTeamId)?.name}
      </p>
      <ul>
        {plan.items.map((item, index) => {
          const resource = resources.find((row) => row.id === item.resourceId);
          return (
            <li key={index}>
              {item.summary} · {item.quantity}{" "}
              {resource && unitLabels[resource.unit]}
            </li>
          );
        })}
      </ul>
      {plan.coordinationNotes && (
        <p className="allocation-notes">{plan.coordinationNotes}</p>
      )}
      <p className="inventory-muted">
        Submitting reserves these quantities together.
      </p>
    </section>
  );
}

export function AllocationWizard({
  operations,
  teams,
  resources,
  locations,
  initialOperation,
}: {
  operations: Option[];
  teams: (Option & { available: boolean })[];
  resources: Resource[];
  locations: Option[];
  initialOperation?: string;
}) {
  const plan = useForm<Plan>({
    defaultValues: {
      operationId: initialOperation ?? "",
      rescueTeamId: "",
      coordinationNotes: "",
      items: [{ ...blankLine }],
    },
  });
  const { fields, append, remove, replace } = useFieldArray({
    control: plan.control,
    name: "items",
  });
  const operationId = useWatch({ control: plan.control, name: "operationId" });
  const requests = useRecords<Request>(
    operationId ? `/api/operations/${operationId}/requests` : null,
  );
  const [review, setReview] = useState<Plan | null>(null);
  const [invalid, setInvalid] = useState("");
  const writer = useOperationWrite({
    endpoint: "/api/allocations",
    idempotent: true,
    success: "Stock reserved.",
    redirect: (id) => `/authority/allocations/${id}?created=1`,
  });
  return (
    <form
      className="inventory-form allocation-wizard"
      onSubmit={plan.handleSubmit(async (value) => {
        setInvalid("");
        if (!review) {
          if (
            value.items.some(
              (line) => !line.stockId || !line.resourceId || !line.locationId,
            )
          ) {
            setInvalid("Select usable stock for every resource line.");
            return;
          }
          setReview(value);
          return;
        }
        await writer.save({
          operationId: review.operationId,
          rescueTeamId: review.rescueTeamId,
          coordinationNotes: review.coordinationNotes,
          items: review.items.map((line) => ({
            resourceId: line.resourceId,
            inventoryLocationId: line.locationId,
            quantity: line.quantity,
            inventoryBatchId: line.batchId || null,
            resourceRequestId: line.requestId || null,
          })),
        });
      })}
    >
      {review ? (
        <ReservationSummary
          plan={review}
          operations={operations}
          teams={teams}
          resources={resources}
        />
      ) : (
        <>
          <div className="inventory-form-grid">
            <FormField
              label="Rescue operation"
              required
              options={[{ id: "", name: "Choose an operation" }, ...operations]}
              {...plan.register("operationId", {
                onChange: () => {
                  replace([{ ...blankLine }]);
                  plan.setValue("rescueTeamId", "");
                },
              })}
            />
            <FormField
              label="Rescue team"
              required
              options={[
                { id: "", name: "Choose a team" },
                ...teams.map((team) => ({
                  id: team.id,
                  name: team.available ? team.name : `${team.name} · Assigned`,
                })),
              ]}
              {...plan.register("rescueTeamId")}
            />
          </div>
          {requests.loading && (
            <p role="status" className="inventory-muted">
              Loading resource requests…
            </p>
          )}
          <Feedback error={requests.error} />
          {fields.map((field, index) => (
            <AllocationLine
              key={field.id}
              index={index}
              form={plan}
              requests={requests.data.filter(
                (request) => request.remainingQty > 0,
              )}
              resources={resources}
              locations={locations}
              canRemove={fields.length > 1}
              onRemove={() => remove(index)}
            />
          ))}
          <Button
            className="justify-self-start"
            type="button"
            variant="outline"
            disabled={fields.length >= 20}
            onClick={() => append({ ...blankLine })}
          >
            <Plus size={17} /> Add resource line
          </Button>
          <FormField
            label="Coordination notes"
            multiline
            maxLength={1500}
            {...plan.register("coordinationNotes")}
          />
        </>
      )}
      <Feedback {...writer.feedback} error={invalid || writer.feedback.error} />
      <div className="inventory-actions">
        {review && (
          <Button
            variant="outline"
            type="button"
            disabled={writer.busy}
            onClick={() => setReview(null)}
          >
            Edit reservation
          </Button>
        )}
        <Button
          type="submit"
          disabled={writer.busy || !teams.length || !operations.length}
        >
          <PackageCheck size={17} />
          {writer.busy
            ? "Reserving…"
            : review
              ? "Confirm reservation"
              : "Review reservation"}
        </Button>
      </div>
    </form>
  );
}
