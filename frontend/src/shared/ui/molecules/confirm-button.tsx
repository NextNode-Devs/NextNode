"use client";

import { Loader2Icon, TriangleAlertIcon } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";

import { MotionDialog } from "@/shared/ui/organisms/motion-dialog";
import { Button } from "@/shared/ui/shadcn/button";

type Props = Pick<ComponentProps<typeof Button>, "variant" | "size"> & {
  /** The button's words, e.g. "Take this job". */
  label: string;
  icon?: ReactNode;
  /** The dialog's question, e.g. "Take this job?". */
  title: string;
  description: string;
  confirmLabel: string;
  /** Shown on the confirm button while it runs, e.g. "Taking…". */
  pendingLabel: string;
  /** Runs the action. Resolve `null` when it worked (the dialog closes), or the message to show. */
  onConfirm: () => Promise<string | null>;
};

/**
 * A button that asks before doing something that can't be undone. While the
 * action runs, both buttons are disabled and the dialog can't be dismissed; a
 * failure is shown in the dialog, which stays open.
 */
export function ConfirmButton({ label, icon, title, description, confirmLabel, pendingLabel, onConfirm, ...button }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const problem = await onConfirm();
    setBusy(false);
    if (problem) setError(problem);
    else setOpen(false);
  };

  return (
    <MotionDialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) setError(null);
      }}
      title={title}
      description={description}
      trigger={
        <Button type="button" {...button}>
          {icon}
          {label}
        </Button>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void confirm()} disabled={busy}>
            {busy ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            {busy ? pendingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </MotionDialog>
  );
}
