"use client";

import { HandshakeIcon, Loader2Icon, UserPlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { can, interestStatusText, type InterestRequest } from "@/entities/interest";
import { parseBudget, PROJECT_LIMITS } from "@/entities/project";
import type { BrowserApi } from "@/shared/api/browser-client";
import { formatMoney } from "@/shared/lib/format-money";
import { toast } from "@/shared/lib/toast";
import { MotionDialog } from "@/shared/ui/organisms/motion-dialog";
import { Button } from "@/shared/ui/shadcn/button";
import { Input } from "@/shared/ui/shadcn/input";
import { Label } from "@/shared/ui/shadcn/label";

import { useInterestDeal } from "../model/use-interest-deal";

type Props = {
  interestId: number;
  myAccountId: number;
  /** For tests; the page uses the signed-in browser client. */
  api?: BrowserApi;
};

const spinner = <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden />;

/**
 * Inside a conversation about buying a developer's project (NN-43): where it
 * stands, and the next step for the viewer. A developer brings in the Team Lead;
 * only the Lead hands the project over; the client accepts or declines.
 */
export function InterestDeal({ interestId, myAccountId, api }: Props) {
  const { state, busy, error, act } = useInterestDeal(interestId, api);
  const router = useRouter();

  if (state.status === "loading") {
    return (
      <p role="status" className="border-b px-4 py-3 text-sm text-muted-foreground">
        Loading the request…
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p role="alert" className="border-b px-4 py-3 text-sm text-destructive">
        {state.message}
      </p>
    );
  }

  const { request } = state;
  const offered = request.handover?.status === "offered" ? request.handover : null;

  const run = async (action: Parameters<typeof act>[0], done?: string) => {
    if ((await act(action)) && done) {
      toast({ title: done, tone: "success" });
      router.refresh();
    }
  };

  return (
    <section aria-label="Buying this project" className="space-y-3 border-b bg-muted/40 px-4 py-3 text-sm">
      <p role="status">
        {interestStatusText(request, myAccountId)}{" "}
        <Link href={`/projects/${request.project_id}`} className="font-medium underline underline-offset-4">
          View {request.project_title}
        </Link>
      </p>
      {offered ? (
        <p>
          Price agreed: <span className="font-semibold tabular-nums">{formatMoney(offered.price_cents, "cad")}</span>
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {can(request, "request_lead") ? (
          <Button size="sm" variant="outline" onClick={() => void run("request_lead", "Team Lead added")} disabled={busy !== null}>
            {busy === "request_lead" ? spinner : <UserPlusIcon aria-hidden />}
            Bring in the Team Lead{request.lead ? ` (${request.lead.name})` : ""}
          </Button>
        ) : null}
        {can(request, "hand_over") ? <HandOverDialog request={request} busy={busy !== null} act={act} /> : null}
        {can(request, "accept_handover") ? <AcceptDialog request={request} busy={busy !== null} act={act} /> : null}
        {can(request, "decline_handover") ? (
          <Button size="sm" variant="outline" onClick={() => void run("decline_handover", "Handover declined")} disabled={busy !== null}>
            {busy === "decline_handover" ? spinner : null}
            Decline
          </Button>
        ) : null}
        {can(request, "withdraw_handover") ? (
          <Button size="sm" variant="outline" onClick={() => void run("withdraw_handover", "Handover withdrawn")} disabled={busy !== null}>
            {busy === "withdraw_handover" ? spinner : null}
            Withdraw the handover
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}

type DialogProps = {
  request: InterestRequest;
  busy: boolean;
  act: ReturnType<typeof useInterestDeal>["act"];
};

/** Only the Team Lead: the price agreed in the chat, then the offer to the client. */
function HandOverDialog({ request, busy, act }: DialogProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cents = parseBudget(price);
    if (cents === null) return setError("Enter the price in dollars, for example 2500.");
    if (cents < PROJECT_LIMITS.minBudgetCents) {
      return setError(`The price must be at least ${formatMoney(PROJECT_LIMITS.minBudgetCents, "cad")}.`);
    }
    setError(null);
    if (await act("hand_over", cents)) {
      setOpen(false);
      toast({ title: "Handover offered", description: `${request.client.name} can now accept it.`, tone: "success" });
    }
  };

  return (
    <MotionDialog
      open={open}
      onOpenChange={setOpen}
      title={`Hand ${request.project_title} over to ${request.client.name}?`}
      description="Use the price you agreed in this conversation. When the client accepts, the project becomes theirs, your team stays on it, and you send them an offer with milestones."
      trigger={
        <Button size="sm" disabled={busy}>
          <HandshakeIcon aria-hidden /> Hand over to client
        </Button>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-price`}>Agreed price (CAD)</Label>
          <Input
            id={`${id}-price`}
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder="2500"
            aria-describedby={`${id}-hint`}
            aria-invalid={error ? true : undefined}
          />
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            At least {formatMoney(PROJECT_LIMITS.minBudgetCents, "cad")}. It becomes the project&apos;s budget.
          </p>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Not yet
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? spinner : null}
            Offer the handover
          </Button>
        </div>
      </form>
    </MotionDialog>
  );
}

/** The client accepts: the project becomes theirs. */
function AcceptDialog({ request, busy, act }: DialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const price = request.handover ? formatMoney(request.handover.price_cents, "cad") : "";

  const accept = async () => {
    if (await act("accept_handover")) {
      setOpen(false);
      toast({ title: "The project is yours", description: "Next, the Team Lead sends you an offer.", tone: "success" });
      router.push(`/projects/${request.project_id}`);
    }
  };

  return (
    <MotionDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next);
      }}
      title={`Accept ${request.project_title}?`}
      description={`It becomes your project for ${price}, and the same team keeps working on it. Next, the Team Lead sends you an offer with the steps and dates, and you pay a deposit to start.`}
      trigger={
        <Button size="sm" disabled={busy}>
          Accept the project
        </Button>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            Not yet
          </Button>
          <Button onClick={() => void accept()} disabled={busy}>
            {busy ? spinner : null}
            Accept the project
          </Button>
        </>
      }
    />
  );
}
