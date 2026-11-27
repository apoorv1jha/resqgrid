"use client";

import { useState } from "react";
import type { ResourceUnit } from "@prisma/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  formatQuantity,
  quantityScale,
  unitLabels,
} from "@/lib/inventory-quantity";
import {
  EditDialog,
  Feedback,
  FormField,
  useOperationWrite,
} from "./form-controls";

type Item = {
  id: string;
  reservedQty: number;
  resource: { name: string; unit: ResourceUnit };
};

function ItemMovementForm({
  allocationId,
  item,
  release,
}: {
  allocationId: string;
  item: Item;
  release?: boolean;
}) {
  const writer = useOperationWrite({
    endpoint: `/api/allocations/${allocationId}${release ? "/release" : ""}`,
    method: release ? "POST" : "PATCH",
    idempotent: true,
    success: release ? "Reservation released." : "Reservation updated.",
  });
  const unit = item.resource.unit;
  return (
    <form
      className="inventory-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        await writer.save({
          items: [{ itemId: item.id, quantity: fields.get("quantity") }],
          reason: fields.get("reason"),
        });
      }}
    >
      <FormField
        name="quantity"
        label={release ? "Quantity to release" : "New reserved quantity"}
        required
        inputMode="decimal"
        maxLength={14}
        defaultValue={
          release ? undefined : String(item.reservedQty / quantityScale(unit))
        }
        hint={`${formatQuantity(item.reservedQty, unit)} ${unitLabels[unit]} currently reserved.`}
      />
      <FormField
        name="reason"
        label="Reason"
        required
        multiline
        minLength={8}
        maxLength={500}
      />
      <Feedback {...writer.feedback} />
      <Button type="submit" disabled={writer.busy}>
        {writer.busy
          ? "Saving…"
          : release
            ? "Release quantity"
            : "Update reservation"}
      </Button>
    </form>
  );
}

export function AllocationItemActions({
  allocationId,
  item,
  canIncrease,
}: {
  allocationId: string;
  item: Item;
  canIncrease: boolean;
}) {
  return (
    <div className="inventory-actions">
      {canIncrease && (
        <EditDialog
          label="Change quantity"
          title="Change reserved quantity"
          description={item.resource.name}
        >
          <ItemMovementForm allocationId={allocationId} item={item} />
        </EditDialog>
      )}
      {item.reservedQty > 0 && (
        <EditDialog
          label="Release"
          title="Release reserved stock"
          description={item.resource.name}
        >
          <ItemMovementForm allocationId={allocationId} item={item} release />
        </EditDialog>
      )}
    </div>
  );
}

export function CoordinationNoteForm({
  id,
  notes,
}: {
  id: string;
  notes: string;
}) {
  const writer = useOperationWrite({
    endpoint: `/api/allocations/${id}`,
    method: "PATCH",
    idempotent: true,
    success: "Coordination notes updated.",
  });
  return (
    <form
      className="inventory-form"
      onSubmit={async (event) => {
        event.preventDefault();
        await writer.save({
          coordinationNotes: new FormData(event.currentTarget).get("notes"),
        });
      }}
    >
      <FormField
        label="Coordination notes"
        name="notes"
        multiline
        defaultValue={notes}
        maxLength={1500}
        hint="Visible to ground officers assigned to the operation’s area."
      />
      <Feedback {...writer.feedback} />
      <Button type="submit" disabled={writer.busy}>
        Save coordination notes
      </Button>
    </form>
  );
}

export function CancellationDialog({ id, code }: { id: string; code: string }) {
  const [open, setOpen] = useState(false);
  const writer = useOperationWrite({
    endpoint: `/api/allocations/${id}/cancel`,
    idempotent: true,
    success: "Allocation cancelled and reservations released.",
  });
  return (
    <div>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!writer.busy) setOpen(value);
        }}
      >
        <DialogTrigger asChild>
          <Button variant="destructive">Cancel allocation</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Cancel {code}</DialogTitle>
          <DialogDescription>
            All remaining reservations will be released. Each release stays in
            the inventory ledger.
          </DialogDescription>
          <form
            className="user-form"
            onSubmit={async (event) => {
              event.preventDefault();
              const reason = new FormData(event.currentTarget).get("reason");
              if (await writer.save({ reason })) setOpen(false);
            }}
          >
            <FormField
              name="reason"
              label="Cancellation reason"
              multiline
              required
              minLength={8}
              maxLength={500}
            />
            <Feedback error={writer.feedback.error} />
            <div className="dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={writer.busy}
                onClick={() => setOpen(false)}
              >
                Keep allocation
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={writer.busy}
              >
                {writer.busy ? "Cancelling…" : "Confirm cancellation"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Feedback success={writer.feedback.success} />
    </div>
  );
}
