"use client";

import {
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export type Option = { id: string; name: string };
type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  options?: Option[];
  multiline?: boolean;
  hint?: string;
};
export function FormField({
  label,
  options,
  multiline,
  hint,
  ...props
}: FieldProps) {
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      {options ? (
        <select
          id={id}
          className="input"
          {...(props as React.SelectHTMLAttributes<HTMLSelectElement>)}
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      ) : multiline ? (
        <textarea
          id={id}
          className="input"
          rows={3}
          {...(props as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      ) : (
        <Input id={id} {...props} />
      )}
      {hint && <small className="inventory-muted">{hint}</small>}
    </div>
  );
}

type Options = {
  endpoint: string;
  method?: "POST" | "PATCH";
  idempotent?: boolean;
  success?: string;
  redirect?: (id: string) => string;
};
export function useOperationWrite({
  endpoint,
  method = "POST",
  idempotent,
  success = "Changes saved.",
  redirect,
}: Options) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    error?: string;
    success?: string;
  }>({});
  const inFlight = useRef(false);
  const previous = useRef<{ body: string; key: string } | null>(null);

  async function save(data: object) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setFeedback({});
    try {
      const body = JSON.stringify(data);
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (idempotent) {
        if (previous.current?.body !== body)
          previous.current = { body, key: crypto.randomUUID() };
        headers["Idempotency-Key"] = previous.current.key;
      }
      const result = await fetch(endpoint, { method, headers, body });
      const payload = await result.json();
      if (!result.ok) {
        const details = payload.error?.details;
        const firstFieldError = Object.values(details?.fieldErrors ?? {}).find(
          Array.isArray,
        )?.[0];
        setFeedback({
          error:
            details?.formErrors?.[0] ??
            firstFieldError ??
            payload.error?.message ??
            "Changes could not be saved.",
        });
        return false;
      }
      previous.current = null;
      setFeedback({ success });
      if (redirect) router.push(redirect(payload.data.id));
      else router.refresh();
      return true;
    } catch {
      setFeedback({
        error:
          "Couldn’t confirm the result. Retry the same submission to check.",
      });
      return false;
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  return { busy, feedback, save };
}

export function Feedback({
  error,
  success,
}: {
  error?: string;
  success?: string;
}) {
  return (
    <>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="inventory-confirmed" role="status">
          {success}
        </p>
      )}
    </>
  );
}

export function EditDialog({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  busy,
  onConfirm,
  error,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  error?: string;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <Feedback error={error} />
        <div className="dialog-actions">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            Go back
          </Button>
          <Button type="button" disabled={busy} onClick={onConfirm}>
            {busy ? "Saving…" : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
