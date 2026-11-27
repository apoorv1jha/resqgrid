"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import type { ResourceUnit } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { formatQuantity, unitLabels } from "@/lib/inventory-quantity";
import {
  ConfirmDialog,
  Feedback,
  FormField,
  useOperationWrite,
} from "@/features/operations/form-controls";

type Photo = { id: string; fileName: string };
type Line = {
  id: string;
  resource: { name: string; unit: ResourceUnit };
  outstandingQty: number;
  expectedQty: number;
  verifiedReceivedQty: number;
};
type Observation = {
  observedAt: string;
  expectedVersion: number;
  remarks: string;
  evidenceIds: string[];
  items: {
    dispatchItemId: string;
    receivedQty: string;
    damagedQty: string;
    confirmExcess: boolean;
    remarks: string;
    issueType?: string;
  }[];
};

export function DeliveryEvidenceUploader({
  dispatchId,
  photos,
  onChange,
  onBusy,
}: {
  dispatchId: string;
  photos: Photo[];
  onChange: (photos: Photo[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [error, setError] = useState("");
  const busy = useRef(false);
  const [uploading, setUploading] = useState(false);
  return (
    <section className="allocation-line" aria-label="Evidence photos">
      <h2 className="inline-flex items-center gap-2">
        <Camera size={18} /> Evidence photos
      </h2>
      <FormField
        label="Upload evidence photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={uploading || photos.length >= 5}
        hint="Up to five photos. JPEG, PNG, or WebP. Maximum 5 MiB per photo."
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (!file || busy.current) return;
          input.value = "";
          busy.current = true;
          setUploading(true);
          onBusy(true);
          setError("");
          try {
            const data = new FormData();
            data.set("dispatchId", dispatchId);
            data.set("file", file);
            const response = await fetch("/api/delivery-evidence/upload", {
              method: "POST",
              body: data,
            });
            const payload = await response.json();
            if (!response.ok)
              throw new Error(payload.error?.message || "Photo upload failed.");
            onChange([...photos, payload.data]);
          } catch (reason) {
            setError(
              reason instanceof Error ? reason.message : "Photo upload failed.",
            );
          } finally {
            busy.current = false;
            setUploading(false);
            onBusy(false);
          }
        }}
      />
      {uploading && <p role="status">Checking and uploading photo…</p>}
      <Feedback error={error} />
      {photos.length > 0 && (
        <ul>
          {photos.map((photo) => (
            <li key={photo.id}>
              {photo.fileName}{" "}
              <Button
                variant="ghost"
                size="sm"
                type="button"
                disabled={uploading}
                onClick={() =>
                  onChange(photos.filter((item) => item.id !== photo.id))
                }
              >
                Remove attachment
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DeliveryVerificationForm({
  dispatchId,
  lines,
  version,
}: {
  dispatchId: string;
  lines: Line[];
  version: number;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [observation, setObservation] = useState<Observation | null>(null);
  const [error, setError] = useState("");
  const writer = useOperationWrite({
    endpoint: `/api/deliveries/${dispatchId}/verify`,
    idempotent: true,
    success: "Verification recorded.",
    redirect: () => `/officer/deliveries/${dispatchId}?verified=1`,
  });
  return (
    <>
      <form
        className="inventory-form allocation-wizard"
        onSubmit={(event) => {
          event.preventDefault();
          if (uploading) return;
          setError("");
          const fields = new FormData(event.currentTarget);
          const items = lines.flatMap((line) => {
            const receivedQty = String(
              fields.get(`received-${line.id}`) ?? "",
            ).trim();
            const issueType = String(fields.get(`issue-${line.id}`) ?? "");
            if (!receivedQty && !issueType) return [];
            return [
              {
                dispatchItemId: line.id,
                receivedQty: receivedQty || "0",
                damagedQty: String(fields.get(`damaged-${line.id}`) || "0"),
                confirmExcess: fields.has(`excess-${line.id}`),
                remarks: String(fields.get(`remarks-${line.id}`) || ""),
                issueType: issueType || undefined,
              },
            ];
          });
          if (!items.length) {
            setError("Record a quantity or an issue for at least one line.");
            return;
          }
          const entered = fields.get("observedAt");
          const date = entered ? new Date(String(entered)) : new Date();
          if (Number.isNaN(date.getTime())) {
            setError("Use a valid observation time.");
            return;
          }
          setObservation({
            observedAt: date.toISOString(),
            expectedVersion: version,
            remarks: String(fields.get("remarks") || ""),
            evidenceIds: photos.map((photo) => photo.id),
            items,
          });
        }}
      >
        <fieldset className="inventory-form" disabled={writer.busy}>
          {lines.map((line) => {
            const unit = line.resource.unit;
            return (
              <fieldset className="allocation-line" key={line.id}>
                <legend>{line.resource.name}</legend>
                <p className="inventory-muted">
                  Expected {formatQuantity(line.expectedQty, unit)} · Previously
                  verified {formatQuantity(line.verifiedReceivedQty, unit)} ·
                  Outstanding {formatQuantity(line.outstandingQty, unit)}{" "}
                  {unitLabels[unit]}
                </p>
                <div className="inventory-form-grid">
                  <FormField
                    label={`Physically received · ${line.resource.name}`}
                    name={`received-${line.id}`}
                    inputMode="decimal"
                    maxLength={14}
                    hint="Include damaged items. Leave blank to skip this line."
                  />
                  <FormField
                    label={`Damaged received · ${line.resource.name}`}
                    name={`damaged-${line.id}`}
                    inputMode="decimal"
                    maxLength={14}
                    placeholder="0"
                  />
                  <label className="checkbox-label inventory-wide">
                    <input type="checkbox" name={`excess-${line.id}`} /> I
                    physically received more than the outstanding quantity for
                    this line.
                  </label>
                  <FormField
                    label={`Other issue · ${line.resource.name}`}
                    name={`issue-${line.id}`}
                    options={[
                      { id: "", name: "None" },
                      { id: "WRONG_RESOURCE", name: "Wrong resource" },
                      { id: "OTHER", name: "Other" },
                    ]}
                  />
                  <div className="inventory-wide">
                    <FormField
                      label={`Line remarks · ${line.resource.name}`}
                      name={`remarks-${line.id}`}
                      multiline
                      maxLength={1500}
                    />
                  </div>
                </div>
              </fieldset>
            );
          })}
          <FormField
            label="Observation time"
            name="observedAt"
            type="datetime-local"
            step={1}
            hint="Uses your local time. Leave blank to record the current time."
          />
          <FormField
            label="Verification remarks"
            name="remarks"
            multiline
            maxLength={1500}
          />
          <DeliveryEvidenceUploader
            dispatchId={dispatchId}
            photos={photos}
            onChange={setPhotos}
            onBusy={setUploading}
          />
        </fieldset>
        <Feedback {...writer.feedback} error={error || writer.feedback.error} />
        <Button type="submit" disabled={writer.busy || uploading}>
          Review verification
        </Button>
      </form>
      <ConfirmDialog
        open={Boolean(observation)}
        onClose={() => setObservation(null)}
        title="Confirm field verification"
        description={`Submit observations for ${observation?.items.length ?? 0} resource lines. This adds a permanent verification to the delivery history.`}
        confirmLabel="Submit verification"
        busy={writer.busy}
        error={writer.feedback.error}
        onConfirm={async () => {
          if (observation && (await writer.save(observation)))
            setObservation(null);
        }}
      />
    </>
  );
}
