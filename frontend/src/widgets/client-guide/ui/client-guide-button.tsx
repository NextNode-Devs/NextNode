"use client";

import { CircleHelpIcon } from "lucide-react";
import { useState } from "react";

import { useHydrated } from "@/shared/lib/use-hydrated";
import { Button } from "@/shared/ui/shadcn/button";

import { hasSeenGuide, markGuideSeen } from "../model/seen";
import { GuideDialog } from "./guide-dialog";

type Props = {
  accountId: number;
  /** A first-time client (no projects yet) gets the guide once without asking. */
  autoOpen: boolean;
};

/** "How NextNode works" on the client's dashboard (NN-50): opens the guide, and opens it by itself once. */
export function ClientGuideButton({ accountId, autoOpen }: Props) {
  const hydrated = useHydrated();
  // null: not decided by the person yet, so a first visit may open it.
  const [chosen, setChosen] = useState<boolean | null>(null);
  // localStorage is read only once hydrated, so the server and first browser render agree.
  const open = chosen ?? (autoOpen && hydrated && !hasSeenGuide(accountId));

  const change = (next: boolean) => {
    if (!next) markGuideSeen(accountId);
    setChosen(next);
  };

  return (
    <GuideDialog
      open={open}
      onOpenChange={change}
      trigger={
        // Phones: a small button on the role tag's line, so the dashboard keeps its room.
        <Button type="button" variant="outline" className="max-sm:h-7 max-sm:gap-1 max-sm:text-[0.8rem] max-sm:[&_svg]:size-3.5">
          <CircleHelpIcon aria-hidden data-icon="inline-start" />
          <span className="sm:hidden">How it works</span>
          <span className="max-sm:hidden">How NextNode works</span>
        </Button>
      }
    />
  );
}
