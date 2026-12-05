import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";

import type { NextStep } from "../model/next-step";

/** "What to do next", for clients only: one plain sentence, and a link when it's their turn. */
export function NextStepLine({ step, projectTitle }: { step: NextStep; projectTitle: string }) {
  return (
    <div className="rounded-md bg-muted p-3 text-sm">
      <p className="font-medium">What to do next</p>
      <p className="break-words">{step.text}</p>
      {step.action ? (
        <Link
          href={step.action.href}
          aria-label={`${step.action.label}: ${projectTitle}`}
          className="mt-1 inline-flex min-h-9 items-center gap-1 rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {step.action.label}
          <ArrowRightIcon className="size-4 shrink-0" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}
