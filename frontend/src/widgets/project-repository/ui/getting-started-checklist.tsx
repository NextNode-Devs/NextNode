import { CheckCircle2Icon, CircleIcon, ExternalLinkIcon, PartyPopperIcon } from "lucide-react";
import Link from "next/link";

import { CREATE_PR_HELP, type GettingStartedStep } from "@/entities/repository";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";

/** Getting started on the project: four steps that tick themselves from NextNode and GitHub. */
export function GettingStartedChecklist({ steps }: { steps: GettingStartedStep[] }) {
  const done = steps.filter((step) => step.done).length;
  const complete = done === steps.length;
  const percent = Math.round((done / steps.length) * 100);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          <h2>Getting started</h2>
        </CardTitle>
        <CardDescription>
          {complete ? "You're all set. Happy building!" : `${done} of ${steps.length} done. Each step ticks itself.`}
        </CardDescription>
        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Getting started progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
        >
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      </CardHeader>
      <CardContent>
        {complete ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <PartyPopperIcon className="size-4" aria-hidden /> Your first pull request is open. Keep going!
          </p>
        ) : null}
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li key={step.id} className="flex items-start gap-3">
              {step.done ? (
                <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className={`text-sm font-medium ${step.done ? "text-muted-foreground" : ""}`}>
                  <span className="sr-only">{step.done ? "Done: " : "To do: "}</span>
                  {index + 1}. {step.title}
                </p>
                <p className="text-sm text-muted-foreground">{step.hint}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {step.href ? <StepLink href={step.href} label={step.linkLabel ?? "Open"} /> : null}
                  {step.id === "first_pr" && !step.done ? (
                    <StepLink href={CREATE_PR_HELP} label="How to open a pull request" />
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function StepLink({ href, label }: { href: string; label: string }) {
  if (href.startsWith("/")) {
    return (
      <Link className="font-medium underline underline-offset-2" href={href}>
        {label}
      </Link>
    );
  }
  return (
    <a className="inline-flex items-center gap-1 font-medium underline underline-offset-2" href={href} target="_blank" rel="noreferrer">
      {label}
      <ExternalLinkIcon className="size-3.5" aria-hidden />
      <span className="sr-only">(opens GitHub in a new tab)</span>
    </a>
  );
}
