"use client";

import { CheckIcon, Loader2Icon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import {
  acceptFeatureChange,
  declineFeatureChange,
  FEATURE_CHANGE_LIMITS,
  type FeatureChange,
} from "@/entities/feature-change";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { FormField } from "@/shared/ui/molecules/form-field";
import { Alert, AlertDescription } from "@/shared/ui/shadcn/alert";
import { Button } from "@/shared/ui/shadcn/button";
import { Textarea } from "@/shared/ui/shadcn/textarea";

type Props = {
  change: FeatureChange;
  onDecided: (change: FeatureChange) => void;
  /** For tests; the page uses the signed-in browser client. */
  api?: BrowserApi;
};

/** The Team Lead accepts a proposed change, or declines it with a reason the client sees. */
export function DecideFeatureChange({ change, onDecided, api: injected }: Props) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const id = useId();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [pending, setPending] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = (result: Awaited<ReturnType<typeof acceptFeatureChange>>) => {
    setPending(null);
    if (!result.ok) {
      setReasonError(result.error.fields?.reason?.[0] ?? null);
      setError(result.error.message);
      return;
    }
    onDecided(result.data);
  };

  const accept = async () => {
    setPending("accept");
    setError(null);
    finish(await acceptFeatureChange(api, change.id));
  };

  const decline = async (event: FormEvent) => {
    event.preventDefault();
    const text = reason.trim();
    if (!text) return setReasonError("Say why you're declining.");
    if (text.length > FEATURE_CHANGE_LIMITS.reasonMax) {
      return setReasonError(`Up to ${FEATURE_CHANGE_LIMITS.reasonMax} characters.`);
    }
    setPending("decline");
    setError(null);
    finish(await declineFeatureChange(api, change.id, text));
  };

  const busy = pending !== null;
  return (
    <div className="space-y-3">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {declining ? (
        <form onSubmit={decline} noValidate className="space-y-3">
          <FormField
            id={`${id}-reason`}
            label="Why are you declining?"
            required
            error={reasonError ?? undefined}
            hint="The client sees this. You can also talk it through in your chat with them."
          >
            {(aria) => (
              <Textarea
                {...aria}
                required
                rows={3}
                maxLength={FEATURE_CHANGE_LIMITS.reasonMax}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonError(null);
                }}
                disabled={busy}
              />
            )}
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" disabled={busy}>
              {pending === "decline" ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
              {pending === "decline" ? "Declining…" : "Decline change"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDeclining(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={accept} disabled={busy}>
              {pending === "accept" ? (
                <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <CheckIcon aria-hidden />
              )}
              {pending === "accept" ? "Accepting…" : "Accept change"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDeclining(true)} disabled={busy}>
              Decline…
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Accepting leads to a revised offer. Sending a revised offer for a change is planned and not built yet; the
            signed offer, milestones and payments stay as they are.
          </p>
        </div>
      )}
    </div>
  );
}
