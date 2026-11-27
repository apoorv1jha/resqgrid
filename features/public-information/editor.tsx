"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/features/operations/form-controls";
import { savePublicInformation } from "./actions";
import { bulletinKinds, type BulletinKind } from "./kinds";

export type BulletinDraft = {
  id: string;
  revision: string;
  kind: BulletinKind;
  title: string;
  details: string;
  district: string;
  source: string;
  phone: string | null;
  value: number | null;
  expiry: string;
};

export function BulletinEditor({ draft }: { draft?: BulletinDraft }) {
  const [feedback, submit, pending] = useActionState(savePublicInformation, {
    error: "",
  });
  const [kind, setKind] = useState<BulletinKind>(draft?.kind ?? "ALERT");
  return (
    <form action={submit} className="grid gap-4">
      <input type="hidden" name="id" value={draft?.id ?? ""} />
      <input type="hidden" name="revision" value={draft?.revision ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="Type"
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as BulletinKind)}
          options={Object.entries(bulletinKinds).map(([id, name]) => ({
            id,
            name,
          }))}
        />
        <FormField
          label="District"
          name="district"
          maxLength={80}
          defaultValue={draft?.district}
          hint="Leave blank for coverage across districts."
        />
      </div>
      <FormField
        label="Title"
        name="title"
        required
        maxLength={100}
        defaultValue={draft?.title}
      />
      <FormField
        label="Public details"
        name="details"
        required
        maxLength={1500}
        defaultValue={draft?.details}
        multiline
      />
      <FormField
        label="Official source"
        name="source"
        required
        maxLength={120}
        defaultValue={draft?.source}
        hint="Name the office or organisation that verified the information."
      />
      {kind === "CONTACT" && (
        <FormField
          label="Public phone number"
          name="phone"
          type="tel"
          required
          maxLength={26}
          defaultValue={draft?.phone ?? ""}
        />
      )}
      {kind === "STATISTIC" && (
        <FormField
          label="Total"
          name="value"
          type="number"
          min={0}
          max={2147483647}
          step={1}
          required
          defaultValue={draft?.value ?? ""}
        />
      )}
      <FormField
        label="Expiry date"
        name="expiry"
        type="date"
        required={kind === "ALERT"}
        defaultValue={draft?.expiry}
        hint="Visible through the end of this date in UTC."
      />
      {draft && (
        <p className="inventory-muted">
          Saving changes moves this item to draft for review.
        </p>
      )}
      {feedback.error && <p role="alert">{feedback.error}</p>}
      <div>
        <Button className="chai-solid" disabled={pending}>
          {pending ? "Saving…" : "Save draft"}
        </Button>
      </div>
    </form>
  );
}
