"use client";

import { Loader2Icon, MessagesSquareIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { acceptInterest, can, declineInterest, type InterestRequest } from "@/entities/interest";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { formatMessageTime } from "@/shared/lib/format-date";
import { Badge } from "@/shared/ui/shadcn/badge";
import { Button } from "@/shared/ui/shadcn/button";

type Props = {
  request: InterestRequest;
  /** For tests; the page uses the signed-in browser client. */
  api?: BrowserApi;
};

const STATUS: Record<InterestRequest["status"], string> = {
  pending: "New",
  accepted: "Accepted",
  declined: "Declined",
};

/**
 * One client's request, as the developer it was sent to sees it (NN-43).
 * Accepting opens a private conversation with the client and goes there.
 */
export function IncomingRequest({ request, api: injected }: Props) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const router = useRouter();
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const answer = async (choice: "accept" | "decline") => {
    setBusy(choice);
    setError(null);
    const result = await (choice === "accept" ? acceptInterest : declineInterest)(api, request.id);
    setBusy(null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    if (choice === "accept" && result.data.conversation_id) {
      router.push(`/conversations/${result.data.conversation_id}`);
      return;
    }
    router.refresh();
  };

  return (
    <li className="space-y-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{request.client.name}</p>
        <Badge variant={request.status === "pending" ? "default" : "secondary"}>{STATUS[request.status]}</Badge>
      </div>
      <p className="break-words whitespace-pre-line text-muted-foreground">{request.message}</p>
      {request.created_at ? (
        <p className="text-xs text-muted-foreground">
          <time dateTime={request.created_at}>{formatMessageTime(request.created_at)}</time>
        </p>
      ) : null}
      {can(request, "accept") ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="sm" onClick={() => void answer("accept")} disabled={busy !== null}>
            {busy === "accept" ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            Accept and reply
          </Button>
          <Button size="sm" variant="outline" onClick={() => void answer("decline")} disabled={busy !== null}>
            {busy === "decline" ? (
              <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden />
            ) : null}
            Decline
          </Button>
        </div>
      ) : request.conversation_id ? (
        <Button asChild size="sm" variant="outline">
          <Link href={`/conversations/${request.conversation_id}`}>
            <MessagesSquareIcon aria-hidden /> Open the conversation
          </Link>
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}
