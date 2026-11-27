"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useForm, type UseFormReturn } from "react-hook-form";
import { PackagePlus, Plus, Wrench, SlidersHorizontal } from "lucide-react";
import type {
  InventoryLocation,
  Resource,
  ResourceCategory,
  ResourceUnit,
} from "@prisma/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { quantityScale, unitLabels, units } from "@/lib/inventory-quantity";

type Fields = Record<string, string | boolean>;
type Form = UseFormReturn<Fields>;
type Choice = { id: string; name: string; isActive: boolean };
type StockResource = Choice & {
  sku: string;
  unit: ResourceUnit;
  requiresExpiryTracking?: boolean;
};
type Target = {
  resource: StockResource;
  location: Choice;
  batch: { id: string; batchNumber: string } | null;
  expired: boolean;
  recordedAvailableQty?: number;
  recordedMaintenanceQty?: number;
};

function Field({
  form,
  name,
  label,
  choices,
  required,
  type = "text",
  maxLength,
  minLength,
  hint,
  inputMode,
}: {
  form: Form;
  name: string;
  label: string;
  choices?: { value: string; label: string }[];
  required?: boolean;
  type?: string;
  minLength?: number;
  maxLength?: number;
  hint?: string;
  inputMode?: "numeric" | "decimal";
}) {
  const id = useId();
  const message = form.formState.errors[name]?.message;
  const control = {
    ...form.register(name),
    id,
    required,
    "aria-invalid": Boolean(message),
    "aria-describedby": message || hint ? `${id}-help` : undefined,
  };
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      {choices ? (
        <select className="input" {...control}>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea
          className="input"
          {...control}
          rows={3}
          minLength={minLength}
          maxLength={maxLength}
        />
      ) : (
        <Input
          {...control}
          type={type}
          minLength={minLength}
          maxLength={maxLength}
          inputMode={inputMode}
        />
      )}
      {(message || hint) && (
        <small
          id={`${id}-help`}
          className={message ? "field-error" : "inventory-muted"}
        >
          {message || hint}
        </small>
      )}
    </div>
  );
}

function Checkbox({
  form,
  name,
  children,
}: {
  form: Form;
  name: string;
  children: ReactNode;
}) {
  return (
    <label className="checkbox-label">
      <input type="checkbox" {...form.register(name)} />
      {children}
    </label>
  );
}

function useInventoryForm(
  initial: Fields,
  endpoint: string,
  method: "POST" | "PATCH",
  keyRequired = false,
) {
  const form = useForm<Fields>({ defaultValues: initial });
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const previous = useRef<{ body: string; key: string } | null>(null);
  const router = useRouter();
  const { clearErrors, setError: setFieldError } = form;

  async function save(
    data: Fields | Record<string, unknown>,
    onSuccess?: (id: string) => void,
  ) {
    setError("");
    setStatus("");
    clearErrors();
    const body = JSON.stringify(data);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (keyRequired) {
      if (previous.current?.body !== body)
        previous.current = { body, key: crypto.randomUUID() };
      headers["Idempotency-Key"] = previous.current.key;
    }
    try {
      const response = await fetch(endpoint, { method, headers, body });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error?.message ?? "Couldn’t save the change.");
        for (const [field, messages] of Object.entries(
          result.error?.details?.fieldErrors ?? {},
        )) {
          if (Array.isArray(messages) && typeof messages[0] === "string")
            setFieldError(field, { message: messages[0] });
        }
        const formError = result.error?.details?.formErrors?.[0];
        if (formError) setError(formError);
        return false;
      }
      previous.current = null;
      setStatus(keyRequired ? "Stock movement recorded." : "Changes saved.");
      if (onSuccess) onSuccess(result.data.id);
      else router.refresh();
      return true;
    } catch {
      setError(
        "Couldn’t confirm the result. Retry the same submission to check.",
      );
      return false;
    }
  }
  return { form, status, error, save };
}

function Feedback({ error, status }: { error: string; status?: string }) {
  return (
    <>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="inventory-confirmed" role="status">
          {status}
        </p>
      )}
    </>
  );
}

function CatalogEditor({
  editor,
  heading,
  children,
  deactivate,
  areaChanged,
  onSave,
}: {
  editor: ReturnType<typeof useInventoryForm>;
  heading: string;
  children: ReactNode;
  deactivate?: (values: Fields) => boolean;
  areaChanged?: (values: Fields) => boolean;
  onSave?: (values: Fields) => Promise<boolean>;
}) {
  const { form, error, status, save } = editor;
  const [review, setReview] = useState<{
    values: Fields;
    message: string;
  } | null>(null);
  const submit = onSave ?? save;
  const pending = form.formState.isSubmitting;
  return (
    <>
      <form
        className="inventory-form"
        onSubmit={form.handleSubmit(async (values) => {
          if (deactivate?.(values)) {
            setReview({
              values,
              message:
                "Confirm deactivation. The inventory remains in the historical ledger.",
            });
          } else if (areaChanged?.(values)) {
            setReview({
              values,
              message:
                "Confirm the area change. Ground officers will see this location according to the new assignment.",
            });
          } else {
            await submit(values);
          }
        })}
      >
        <fieldset disabled={pending} className="inventory-form-grid">
          {children}
        </fieldset>
        <Feedback error={error} status={status} />
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : heading}
        </Button>
      </form>
      <Dialog
        open={Boolean(review)}
        onOpenChange={(open) => {
          if (!open && !pending) setReview(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Confirm inventory change</DialogTitle>
          <DialogDescription>{review?.message}</DialogDescription>
          <form
            className="dialog-actions mt-5"
            onSubmit={form.handleSubmit(async () => {
              if (review) {
                await submit(review.values);
                setReview(null);
              }
            })}
          >
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setReview(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Confirm change"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ResourceForm({
  resource,
  categories,
}: {
  resource?: Resource;
  categories: Choice[];
}) {
  const router = useRouter();
  const editor = useInventoryForm(
    {
      name: resource?.name ?? "",
      sku: resource?.sku ?? "",
      categoryId: resource?.categoryId ?? "",
      unit: resource?.unit ?? "PIECE",
      description: resource?.description ?? "",
      isActive: resource?.isActive ?? true,
      isConsumable: resource?.isConsumable ?? false,
      requiresExpiryTracking: resource?.requiresExpiryTracking ?? false,
    },
    resource
      ? `/api/inventory/resources/${resource.id}`
      : "/api/inventory/resources",
    resource ? "PATCH" : "POST",
  );
  const { form, save } = editor;
  const allowedCategories = categories.filter(
    (c) => c.isActive || c.id === resource?.categoryId,
  );
  return (
    <CatalogEditor
      editor={editor}
      heading={resource ? "Save resource" : "Register resource"}
      deactivate={(values) => Boolean(resource?.isActive && !values.isActive)}
      onSave={(values) =>
        save(
          values,
          resource
            ? undefined
            : (id) =>
                router.push(`/admin/inventory/resources/${id}?registered=1`),
        )
      }
    >
      <Field
        form={form}
        name="name"
        label="Resource name"
        required
        minLength={2}
        maxLength={100}
      />
      <Field
        form={form}
        name="sku"
        label="SKU"
        required
        minLength={2}
        maxLength={40}
        hint="Letters, digits, hyphens and underscores."
      />
      <Field
        form={form}
        name="categoryId"
        label="Category"
        required
        choices={[
          { value: "", label: "Select category" },
          ...allowedCategories.map((c) => ({
            value: c.id,
            label: c.isActive ? c.name : `${c.name} (inactive)`,
          })),
        ]}
      />
      <Field
        form={form}
        name="unit"
        label="Stock unit"
        choices={units.map((unit) => ({
          value: unit,
          label: unitLabels[unit],
        }))}
      />
      <div className="inventory-wide">
        <Field
          form={form}
          name="description"
          label="Description"
          type="textarea"
          maxLength={1000}
        />
      </div>
      <Checkbox form={form} name="isConsumable">
        Consumable
      </Checkbox>
      <Checkbox form={form} name="requiresExpiryTracking">
        Require expiry tracking
      </Checkbox>
      <Checkbox form={form} name="isActive">
        Active resource
      </Checkbox>
    </CatalogEditor>
  );
}

export function CategoryForm({ category }: { category?: ResourceCategory }) {
  const editor = useInventoryForm(
    {
      name: category?.name ?? "",
      description: category?.description ?? "",
      isActive: category?.isActive ?? true,
    },
    category
      ? `/api/inventory/categories/${category.id}`
      : "/api/inventory/categories",
    category ? "PATCH" : "POST",
  );
  return (
    <CatalogEditor
      editor={editor}
      heading={category ? "Save category" : "Create category"}
      deactivate={(values) => Boolean(category?.isActive && !values.isActive)}
      onSave={async (values) => {
        const saved = await editor.save(values);
        if (saved && !category) editor.form.reset();
        return saved;
      }}
    >
      <Field
        form={editor.form}
        name="name"
        label="Category name"
        required
        minLength={2}
        maxLength={100}
      />
      <div className="inventory-wide">
        <Field
          form={editor.form}
          name="description"
          label="Description"
          type="textarea"
          maxLength={1000}
        />
      </div>
      <Checkbox form={editor.form} name="isActive">
        Active category
      </Checkbox>
    </CatalogEditor>
  );
}

export function EditCategoryDialog({
  category,
}: {
  category: ResourceCategory;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          aria-label={`Edit ${category.name}`}
        >
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Edit category</DialogTitle>
        <DialogDescription>{category.name}</DialogDescription>
        <div className="mt-5">
          <CategoryForm category={category} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function LocationForm({
  location,
  areas,
}: {
  location?: InventoryLocation;
  areas: { id: string; name: string; district: string }[];
}) {
  const router = useRouter();
  const editor = useInventoryForm(
    {
      name: location?.name ?? "",
      code: location?.code ?? "",
      address: location?.address ?? "",
      district: location?.district ?? "",
      state: location?.state ?? "",
      areaId: location?.areaId ?? "",
      isActive: location?.isActive ?? true,
    },
    location
      ? `/api/inventory/locations/${location.id}`
      : "/api/inventory/locations",
    location ? "PATCH" : "POST",
  );
  const { form, save } = editor;
  return (
    <CatalogEditor
      editor={editor}
      heading={location ? "Save location" : "Create location"}
      deactivate={(values) => Boolean(location?.isActive && !values.isActive)}
      areaChanged={(values) =>
        Boolean(location && values.areaId !== (location.areaId ?? ""))
      }
      onSave={(values) =>
        save(
          { ...values, areaId: values.areaId || null },
          location
            ? undefined
            : (id) =>
                router.push(`/admin/inventory/locations/${id}?registered=1`),
        )
      }
    >
      <Field
        form={form}
        name="name"
        label="Location name"
        required
        minLength={2}
        maxLength={100}
      />
      <Field
        form={form}
        name="code"
        label="Location code"
        required
        minLength={2}
        maxLength={40}
      />
      <div className="inventory-wide">
        <Field
          form={form}
          name="address"
          label="Address"
          required
          minLength={2}
          maxLength={250}
        />
      </div>
      <Field
        form={form}
        name="district"
        label="District"
        required
        minLength={2}
        maxLength={100}
      />
      <Field
        form={form}
        name="state"
        label="State"
        required
        minLength={2}
        maxLength={100}
      />
      <Field
        form={form}
        name="areaId"
        label="Officer assignment area"
        choices={[
          { value: "", label: "Unassigned" },
          ...areas.map((area) => ({
            value: area.id,
            label: `${area.name} · ${area.district}`,
          })),
        ]}
      />
      <Checkbox form={form} name="isActive">
        Active location
      </Checkbox>
    </CatalogEditor>
  );
}

const stockActions = {
  in: { title: "Add stock", Icon: PackagePlus },
  adjust: { title: "Adjust stock", Icon: SlidersHorizontal },
  maintenance: { title: "Maintenance and unusable stock", Icon: Wrench },
};

function StockDialog({
  kind,
  resources = [],
  locations = [],
  target,
}: {
  kind: keyof typeof stockActions;
  resources?: StockResource[];
  locations?: Choice[];
  target?: Target;
}) {
  const { title, Icon } = stockActions[kind];
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(false);
  const editor = useInventoryForm(
    {
      resourceId: target?.resource.id ?? "",
      locationId: target?.location.id ?? "",
      quantity: "",
      reason: "",
      batchNumber: "",
      expiryDate: "",
      transactionType:
        kind === "adjust"
          ? "STOCK_ADJUSTMENT_OUT"
          : target?.expired
            ? "MARK_UNUSABLE"
            : "MARK_MAINTENANCE",
      source: target?.recordedAvailableQty === 0 ? "MAINTENANCE" : "AVAILABLE",
      disposition: target?.expired ? "EXPIRED" : "DAMAGED",
    },
    `/api/inventory/stock/${kind}`,
    "POST",
    true,
  );
  const { form, error, status, save } = editor;
  const selectedResource =
    target?.resource ??
    resources.find((r) => r.id === form.watch("resourceId"));
  const transactionType = form.watch("transactionType");
  const pending = form.formState.isSubmitting;
  const post = async (values: Fields) => {
    if (!review) {
      setReview(true);
      return;
    }
    const body: Record<string, unknown> = {
      resourceId: values.resourceId,
      locationId: values.locationId,
      quantity: values.quantity,
    };
    if (values.reason) body.reason = values.reason;
    if (target?.batch) body.batchId = target.batch.id;
    if (kind === "in") {
      if (values.batchNumber) body.batchNumber = values.batchNumber;
      if (values.expiryDate) body.expiryDate = values.expiryDate;
    } else {
      body.transactionType = values.transactionType;
      if (values.transactionType === "MARK_UNUSABLE") {
        body.disposition = values.disposition;
        body.source = values.source;
      }
    }
    const saved = await save(body);
    setReview(false);
    if (saved) {
      form.reset();
      setOpen(false);
    }
  };
  const adjustmentChoices = [
    ...(target
      ? [{ value: "STOCK_ADJUSTMENT_OUT", label: "Decrease available stock" }]
      : [{ value: "STOCK_ADJUSTMENT_OUT", label: "Decrease unbatched stock" }]),
    {
      value: "STOCK_ADJUSTMENT_IN",
      label: target ? "Increase available stock" : "Increase unbatched stock",
    },
  ];
  const maintenanceChoices = [
    ...(!target?.expired
      ? [
          { value: "MARK_MAINTENANCE", label: "Move to maintenance" },
          { value: "RESTORE_FROM_MAINTENANCE", label: "Restore to available" },
        ]
      : []),
    {
      value: "MARK_UNUSABLE",
      label: target?.expired
        ? "Mark expired stock unusable"
        : "Mark damaged stock unusable",
    },
  ];
  return (
    <div className="inventory-stock-action">
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) {
            setOpen(next);
            setReview(false);
          }
        }}
      >
        <DialogTrigger asChild>
          <Button
            size={target ? "sm" : "default"}
            variant={kind === "in" ? "default" : "outline"}
            aria-label={target ? `${title} for ${target.resource.name}` : title}
          >
            <Icon size={16} />{" "}
            {kind === "maintenance" ? "Update condition" : title}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {target
              ? `${target.resource.name} · ${target.location.name}${target.batch ? ` · Batch ${target.batch.batchNumber}` : ""}`
              : "Choose a resource and location to record the movement."}
          </DialogDescription>
          <form className="user-form" onSubmit={form.handleSubmit(post)}>
            {review && (
              <p className="inventory-review" role="status">
                Confirm this movement of {form.getValues("quantity")}{" "}
                {selectedResource && unitLabels[selectedResource.unit]}. Posting
                creates a permanent ledger entry.
              </p>
            )}
            <fieldset disabled={pending || review} className="grid gap-4">
              {!target && (
                <>
                  <Field
                    form={form}
                    name="resourceId"
                    label="Resource"
                    required
                    choices={[
                      { value: "", label: "Select resource" },
                      ...resources
                        .filter(
                          (r) =>
                            r.isActive &&
                            (kind !== "adjust" || !r.requiresExpiryTracking),
                        )
                        .map((r) => ({
                          value: r.id,
                          label: `${r.name} · ${r.sku}`,
                        })),
                    ]}
                  />
                  <Field
                    form={form}
                    name="locationId"
                    label="Location"
                    required
                    choices={[
                      { value: "", label: "Select location" },
                      ...locations
                        .filter((l) => l.isActive)
                        .map((l) => ({ value: l.id, label: l.name })),
                    ]}
                  />
                </>
              )}
              {kind === "adjust" && (
                <Field
                  form={form}
                  name="transactionType"
                  label="Adjustment type"
                  choices={adjustmentChoices}
                />
              )}
              {kind === "maintenance" && (
                <Field
                  form={form}
                  name="transactionType"
                  label="Condition change"
                  choices={maintenanceChoices}
                />
              )}
              {transactionType === "MARK_UNUSABLE" && (
                <Field
                  form={form}
                  name="source"
                  label="Move from"
                  choices={[
                    { value: "AVAILABLE", label: "Recorded available balance" },
                    {
                      value: "MAINTENANCE",
                      label: "Recorded maintenance balance",
                    },
                  ]}
                />
              )}
              {kind === "in" && (
                <>
                  <Field
                    form={form}
                    name="batchNumber"
                    label="Batch number"
                    minLength={2}
                    maxLength={40}
                    required={selectedResource?.requiresExpiryTracking}
                    hint="Use the existing batch number for a repeat receipt."
                  />
                  <Field
                    form={form}
                    name="expiryDate"
                    label="Expiry date"
                    type="date"
                    hint={
                      selectedResource?.requiresExpiryTracking
                        ? "Required for a new batch. Stock remains usable through this date in UTC."
                        : "Optional when creating a batch."
                    }
                  />
                </>
              )}
              <Field
                form={form}
                name="quantity"
                label="Quantity"
                required
                maxLength={14}
                inputMode={
                  selectedResource &&
                  quantityScale(selectedResource.unit) === 1000
                    ? "decimal"
                    : "numeric"
                }
                hint={
                  selectedResource
                    ? `Enter quantity in ${unitLabels[selectedResource.unit]}.`
                    : undefined
                }
              />
              <Field
                form={form}
                name="reason"
                label="Reason"
                type="textarea"
                minLength={8}
                maxLength={500}
                required={kind !== "in"}
              />
            </fieldset>
            <Feedback error={error} />
            <div className="dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => (review ? setReview(false) : setOpen(false))}
              >
                {review ? "Back" : "Cancel"}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending
                  ? "Posting…"
                  : review
                    ? "Confirm and post"
                    : "Review movement"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Feedback error="" status={!open ? status : ""} />
    </div>
  );
}

export function StockInDialog({
  resources,
  locations,
}: {
  resources: StockResource[];
  locations: Choice[];
}) {
  return <StockDialog kind="in" resources={resources} locations={locations} />;
}

export function StockAdjustmentDialog(
  props:
    | { target: Target }
    | { resources: StockResource[]; locations: Choice[] },
) {
  return <StockDialog kind="adjust" {...props} />;
}

export function MaintenanceDialog({ target }: { target: Target }) {
  return <StockDialog kind="maintenance" target={target} />;
}

export function NewLocationDialog({
  areas,
}: {
  areas: Parameters<typeof LocationForm>[0]["areas"];
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus size={17} /> Add location
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Add inventory location</DialogTitle>
        <DialogDescription>
          Register a warehouse, depot or other stock location.
        </DialogDescription>
        <div className="mt-5">
          <LocationForm areas={areas} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
