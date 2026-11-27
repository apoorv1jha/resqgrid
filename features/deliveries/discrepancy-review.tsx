"use client";

import type { DiscrepancyType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import {
  EditDialog,
  Feedback,
  FormField,
  useOperationWrite,
} from "@/features/operations/form-controls";
import { resolutions } from "./labels";

type Action = "review" | "request-reverification" | "resolve";
const labels: Record<Action, string> = {
  review: "Review discrepancy",
  "request-reverification": "Request re-verification",
  resolve: "Record resolution",
};

export function DiscrepancyReviewDialog({
  id,
  type,
  action,
  remainingQty,
}: {
  id: string;
  type: DiscrepancyType;
  action: Action;
  remainingQty: number;
}) {
  return (
    <EditDialog
      label={labels[action]}
      title={labels[action]}
      description={
        action === "resolve"
          ? "Record the evidence supporting this resolution."
          : "This action adds a permanent entry to the review timeline."
      }
    >
      <ReviewForm
        id={id}
        type={type}
        action={action}
        remainingQty={remainingQty}
      />
    </EditDialog>
  );
}

function ReviewForm({
  id,
  type,
  action,
  remainingQty,
}: {
  id: string;
  type: DiscrepancyType;
  action: Action;
  remainingQty: number;
}) {
  const writer = useOperationWrite({
    endpoint: `/api/discrepancies/${id}/${action}`,
    idempotent: true,
  });
  const blocked =
    action === "resolve" && type === "SHORTAGE" && remainingQty > 0;
  return (
    <form
      className="user-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (blocked) return;
        const fields = new FormData(event.currentTarget);
        await writer.save({
          notes: fields.get("notes"),
          ...(action === "review" ? { escalate: fields.has("escalate") } : {}),
          ...(action === "resolve" ? { action: fields.get("action") } : {}),
        });
      }}
    >
      {blocked && (
        <p className="inventory-muted">
          An officer must document receipt of the missing stock first.
        </p>
      )}
      {action === "resolve" && (
        <FormField
          label="Resolution action"
          name="action"
          options={resolutions[type]}
        />
      )}
      <FormField
        label="Review notes"
        name="notes"
        multiline
        minLength={8}
        maxLength={500}
        required
      />
      {action === "review" && (
        <label className="checkbox-label">
          <input type="checkbox" name="escalate" /> Escalate for further action
        </label>
      )}
      <Feedback {...writer.feedback} />
      <Button type="submit" disabled={writer.busy || blocked}>
        {labels[action]}
      </Button>
    </form>
  );
}
