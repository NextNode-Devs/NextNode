"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { MotionDialog } from "@/shared/ui/organisms/motion-dialog";
import { Button } from "@/shared/ui/shadcn/button";

type Props = {
  /** The button that opens the dialog; focus returns to it on Cancel or Esc. */
  trigger: ReactNode;
  title: string;
  description: string;
  /** One more sentence in the body: what happens to people who already have the link. */
  note: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Resolves `true` when it worked (the dialog closes) or `false` (it stays open; the caller shows why). */
  onConfirm: () => Promise<boolean>;
};

/** Asks before a change that stops a link working. While it runs, both buttons are disabled and it can't be dismissed. */
export function ConfirmDialog({ trigger, title, description, note, confirmLabel, destructive, onConfirm }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    const done = await onConfirm();
    setBusy(false);
    if (done) setOpen(false);
  };

  return (
    <MotionDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next);
      }}
      title={title}
      description={description}
      trigger={trigger}
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant={destructive ? "destructive" : "default"} onClick={() => void confirm()} disabled={busy}>
            {busy ? <LoaderCircleIcon aria-hidden data-icon="inline-start" className="motion-safe:animate-spin" /> : null}
            {busy ? "Working…" : confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{note}</p>
    </MotionDialog>
  );
}
