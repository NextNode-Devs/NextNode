"use client";

import { Loader2Icon, SendIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import {
  FEATURE_CHANGE_LIMITS,
  proposeFeatureChange,
  type FeatureChange,
  type FeatureChangeKind,
} from "@/entities/feature-change";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { FormField } from "@/shared/ui/molecules/form-field";
import { Alert, AlertDescription } from "@/shared/ui/shadcn/alert";
import { Button } from "@/shared/ui/shadcn/button";
import { Label } from "@/shared/ui/shadcn/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/shadcn/radio-group";
import { Textarea } from "@/shared/ui/shadcn/textarea";

type Props = {
  projectId: number;
  onProposed: (change: FeatureChange) => void;
  /** For tests; the page uses the signed-in browser client. */
  api?: BrowserApi;
};

const { textMin, textMax } = FEATURE_CHANGE_LIMITS;

/** The project's client asks to add or remove a requirement after signing. The Team Lead answers. */
export function ProposeFeatureChange({ projectId, onProposed, api: injected }: Props) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const id = useId();
  const [kind, setKind] = useState<FeatureChangeKind>("add");
  const [text, setText] = useState("");
  const [textError, setTextError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = text.trim();
    if (cleaned.length < textMin || cleaned.length > textMax) {
      setTextError(`Use ${textMin} to ${textMax} characters.`);
      return;
    }
    setPending(true);
    setError(null);
    setSent(false);
    const result = await proposeFeatureChange(api, projectId, { kind, text: cleaned });
    setPending(false);
    if (!result.ok) {
      setTextError(result.error.fields?.text?.[0] ?? null);
      setError(result.error.message);
      return;
    }
    setText("");
    setSent(true);
    onProposed(result.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Ask for a feature change">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">What do you want to do?</legend>
        <RadioGroup value={kind} onValueChange={(value) => setKind(value as FeatureChangeKind)} disabled={pending}>
          <div className="flex items-center gap-2">
            <RadioGroupItem id={`${id}-add`} value="add" />
            <Label htmlFor={`${id}-add`} className="font-normal">
              Add a feature
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem id={`${id}-remove`} value="remove" />
            <Label htmlFor={`${id}-remove`} className="font-normal">
              Remove a feature
            </Label>
          </div>
        </RadioGroup>
      </fieldset>
      <FormField
        id={`${id}-text`}
        label={kind === "add" ? "What should be added?" : "What should be removed?"}
        required
        error={textError ?? undefined}
        hint="Describe it in a sentence or two. The Team Lead accepts or declines it, and the whole team sees it."
      >
        {(aria) => (
          <Textarea
            {...aria}
            required
            rows={3}
            maxLength={textMax}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setTextError(null);
              setSent(false);
            }}
            disabled={pending}
          />
        )}
      </FormField>
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {sent ? (
        <p role="status" className="text-sm font-medium">
          Sent. The Team Lead has been told.
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <SendIcon aria-hidden />}
        {pending ? "Sending…" : "Send to the Team Lead"}
      </Button>
    </form>
  );
}
