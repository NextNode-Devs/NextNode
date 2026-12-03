import { InboxIcon, MessagesSquareIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";

import { interestStatusText, type InterestPanel } from "@/entities/interest";
import { IncomingRequest } from "@/features/answer-interest";
import { InterestedButton } from "@/features/send-interest";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";

type Props = {
  projectTitle: string;
  panel: InterestPanel | null;
  loadError: string | null;
};

/** The client's "Interested" button and request, or the requests sent to this developer. */
export function InterestCard({ projectTitle, panel, loadError }: Props) {
  if (loadError || !panel) {
    return (
      <Card>
        <CardContent className="flex items-start gap-2 text-sm text-destructive" role="alert">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          We couldn&apos;t load interest requests. {loadError ?? ""} Try again in a moment.
        </CardContent>
      </Card>
    );
  }
  if (panel.viewer === "other") return null;

  if (panel.viewer === "team") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Interested clients</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {panel.incoming.length === 0 ? (
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <InboxIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              No requests yet. When a client is interested in this project, their request shows here.
            </p>
          ) : (
            <ul className="space-y-3" aria-label="Requests sent to you">
              {panel.incoming.map((request) => (
                <IncomingRequest key={request.id} request={request} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    );
  }

  const mine = panel.mine;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          <h2>Want this project?</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {mine ? (
          <>
            <p role="status">{interestStatusText(mine, mine.client.account_id)}</p>
            {mine.conversation_id ? (
              <Button asChild variant="outline" className="w-full">
                <Link href={`/conversations/${mine.conversation_id}`}>
                  <MessagesSquareIcon aria-hidden /> Open the conversation
                </Link>
              </Button>
            ) : null}
          </>
        ) : panel.can_send ? (
          <>
            <p className="text-muted-foreground">
              Buy it as it is, or ask the team to change it for you. Only the Team Lead can hand it over.
            </p>
            <InterestedButton projectId={panel.project_id} projectTitle={projectTitle} team={panel.team} />
          </>
        ) : (
          <p className="text-muted-foreground">{panel.reason}</p>
        )}
      </CardContent>
    </Card>
  );
}
