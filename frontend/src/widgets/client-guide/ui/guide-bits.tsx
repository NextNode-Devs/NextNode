import { PlusIcon } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { PrototypeBadge } from "@/shared/ui/molecules/prototype-badge";

import type { GuideStep } from "../model/steps";

/**
 * One word on the screen, explained in plain words. The slideshow heads it
 * "Terminology"; `/guide` shows just the bubble (`labelled={false}`).
 */
export function GuideTerm({ term, labelled = true }: { term: NonNullable<GuideStep["term"]>; labelled?: boolean }) {
  if (!labelled) {
    return (
      <p className="rounded-lg bg-muted px-3 py-2.5 text-sm leading-relaxed">
        <strong className="font-semibold">{term.word}:</strong> {term.meaning}
      </p>
    );
  }
  return (
    <dl className="rounded-lg bg-muted px-3 py-2.5 text-sm leading-relaxed">
      <dt className="text-xs font-medium text-muted-foreground">Terminology</dt>
      <dd className="mt-0.5">
        <strong className="font-semibold">{term.word}:</strong> {term.meaning}
      </dd>
    </dl>
  );
}

/** What the running product doesn't do yet, with its Planned or Prototype badge at the top right. */
export function GuideNote({ note }: { note: NonNullable<GuideStep["note"]> }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-dashed border-muted-foreground/50 px-3 py-2.5 text-[13px] leading-normal text-muted-foreground">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">{note.heading}</span>
        <PrototypeBadge label={note.badge} />
      </div>
      <p className="text-foreground/80">{note.text}</p>
    </div>
  );
}

/** The step's title, with its Prototype badge on the right when the step is one. */
export function GuideTitle({ step, id, as: Tag = "h2", className }: { step: GuideStep; id?: string; as?: "h2" | "h3"; className?: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <Tag id={id} className={cn("text-xl font-semibold tracking-tight", className)}>
        {step.title}
      </Tag>
      {step.badge ? <PrototypeBadge label={step.badge} className="mt-1 shrink-0" /> : null}
    </div>
  );
}

/** The `/guide` page's step marker: a number, or a centred "+" for the optional path. */
export function StepMarker({ number }: { number: number | null }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full font-semibold",
        number === null ? "border border-muted-foreground/60" : "bg-primary text-primary-foreground",
      )}
    >
      {number === null ? <PlusIcon className="size-3.5" strokeWidth={2.5} /> : number}
    </span>
  );
}
