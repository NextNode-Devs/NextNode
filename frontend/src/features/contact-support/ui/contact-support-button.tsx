"use client";

import { LifeBuoyIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { MotionDialog } from "@/shared/ui/organisms/motion-dialog";
import { PrototypeBadge } from "@/shared/ui/molecules/prototype-badge";
import { Button } from "@/shared/ui/shadcn/button";

type Props = {
  /** `compact` shows only the icon on phones; `nav` looks like a row of the sidebar navigation. */
  variant?: "default" | "compact" | "nav";
  /** Extra help shown under the message (the client guide link, NN-50). */
  extra?: ReactNode;
};

/**
 * "Contact support" (NN-40, stakeholder Q5). Disputes are handled by the
 * project's Team Lead first; this is the escalation route. Phase 2 shows a
 * prototype message: no support desk exists yet and nothing is sent.
 */
export function ContactSupportButton({ variant = "default", extra }: Props) {
  const [open, setOpen] = useState(false);
  const compact = variant === "compact";

  return (
    <MotionDialog
      open={open}
      onOpenChange={setOpen}
      title="Contact support"
      description="NextNode is a prototype. Support is not available yet, so nothing is sent from here."
      trigger={
        variant === "nav" ? (
          <button
            type="button"
            title="Contact support"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none group-data-[collapsed=true]/sidebar:justify-center group-data-[collapsed=true]/sidebar:px-0"
          >
            <LifeBuoyIcon className="size-4 shrink-0" aria-hidden />
            {/* In a sidebar collapsed to icons the words stay for screen readers. */}
            <span className="truncate group-data-[collapsed=true]/sidebar:sr-only">Contact support</span>
          </button>
        ) : (
          <Button type="button" variant="ghost" size="sm" aria-label={compact ? "Contact support" : undefined}>
            <LifeBuoyIcon aria-hidden data-icon="inline-start" />
            <span className={compact ? "sr-only sm:not-sr-only" : undefined}>
              {compact ? "Support" : "Contact support"}
            </span>
          </Button>
        )
      }
      footer={
        <Button type="button" onClick={() => setOpen(false)}>
          Got it
        </Button>
      }
    >
      <div className="grid gap-3 text-sm">
        <PrototypeBadge />
        <p>
          Disagreements inside a project go to the project&apos;s Team Lead first. Support is for issues that need to be
          escalated beyond the team.
        </p>
        {/* Following a link here closes the dialog first: Next keeps the page you left
            alive for going back, so an open dialog would still be open on return. */}
        {extra ? (
          <div
            onClickCapture={(event) => {
              if ((event.target as HTMLElement).closest("a")) setOpen(false);
            }}
          >
            {extra}
          </div>
        ) : null}
      </div>
    </MotionDialog>
  );
}
