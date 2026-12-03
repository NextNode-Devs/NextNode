"use client";

import { Loader2Icon, SendIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { INTEREST_MESSAGE_MAX, sendInterest, type Person } from "@/entities/interest";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { MotionDialog } from "@/shared/ui/organisms/motion-dialog";
import { Button } from "@/shared/ui/shadcn/button";
import { Label } from "@/shared/ui/shadcn/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/shadcn/radio-group";
import { Textarea } from "@/shared/ui/shadcn/textarea";

type Props = {
  projectId: number;
  projectTitle: string;
  /** Who the client can write to; the Team Lead first. */
  team: Person[];
  /** For tests; the page uses the signed-in browser client. */
  api?: BrowserApi;
};

/**
 * "Interested": a client writes to someone on a developer project's team about
 * buying it or having it changed for them (NN-43). The developer answers; if they
 * accept, the two talk in a new conversation.
 */
export function InterestedButton({ projectId, projectTitle, team, api: injected }: Props) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(team[0] ? String(team[0].account_id) : "");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const text = message.trim();
    if (!to) return setError("Choose who to write to.");
    if (!text) return setError("Write a message first.");
    setSending(true);
    setError(null);
    const result = await sendInterest(api, projectId, Number(to), text);
    setSending(false);
    if (!result.ok) {
      setError(result.error.fields?.message?.[0] ?? result.error.message);
      return;
    }
    setOpen(false);
    setMessage("");
    toast({
      title: "Request sent",
      description: `${result.data.developer.name} will get a notification and can answer you.`,
      tone: "success",
    });
    router.refresh();
  };

  return (
    <MotionDialog
      open={open}
      onOpenChange={(next) => {
        if (!sending) setOpen(next);
      }}
      title={`Interested in ${projectTitle}?`}
      description="Tell the team what you need: buy it as it is, or have it changed for you. If they accept, you can talk in a private conversation."
      trigger={
        <Button className="w-full">
          <SendIcon aria-hidden /> Interested
        </Button>
      }
    >
      <form id={`${id}-form`} onSubmit={send} noValidate className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Write to</legend>
          <RadioGroup value={to} onValueChange={setTo} className="space-y-1">
            {team.map((person, index) => (
              <label
                key={person.account_id}
                htmlFor={`${id}-${person.account_id}`}
                className="flex min-h-9 items-center gap-2 text-sm"
              >
                <RadioGroupItem id={`${id}-${person.account_id}`} value={String(person.account_id)} />
                {person.name}
                {index === 0 ? <span className="text-muted-foreground">(Team Lead)</span> : null}
              </label>
            ))}
          </RadioGroup>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-message`}>Message</Label>
          <Textarea
            id={`${id}-message`}
            value={message}
            maxLength={INTEREST_MESSAGE_MAX}
            rows={4}
            placeholder="For example: I run a gym and would like this for my members. Could you add bookings?"
            onChange={(event) => setMessage(event.target.value)}
            aria-describedby={`${id}-count`}
            aria-invalid={error ? true : undefined}
          />
          <p id={`${id}-count`} className="text-right text-xs text-muted-foreground tabular-nums">
            {message.length} / {INTEREST_MESSAGE_MAX}
          </p>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={sending}>
            Cancel
          </Button>
          <Button type="submit" disabled={sending}>
            {sending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            {sending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </form>
    </MotionDialog>
  );
}
