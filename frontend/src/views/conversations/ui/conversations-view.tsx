import { redirect } from "next/navigation";
import { Suspense } from "react";

import { isConversationId } from "@/entities/conversation";
import { getViewer, routeFor } from "@/entities/viewer";
import { RealtimeProvider } from "@/shared/api/realtime";
import { isAuthConfigured } from "@/shared/config/env.public";
import { cn } from "@/shared/lib/utils";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { PageCard } from "@/shared/ui/molecules/page-card";

import { ConversationsScreen } from "./conversations-screen";

type Props = { conversationId?: Promise<string> };

/**
 * The full-screen chat (`ConversationsScreen`): a wide bar of chats, the open
 * chat's files, people and project beside it, typing and online in it. On a
 * phone it shows one at a time — the list, or the conversation with a way back.
 */
export function ConversationsView({ conversationId }: Props) {
  const page = (
    <>
      <PageCard fit>
        <Suspense fallback={<LoadingCards count={2} label="Loading your conversations" />}>
          <Conversations conversationId={conversationId} />
        </Suspense>
      </PageCard>
    </>
  );
  return isAuthConfigured() ? <RealtimeProvider>{page}</RealtimeProvider> : page;
}

async function Conversations(props: Props) {
  const conversationId = props.conversationId ? await props.conversationId : undefined;
  const path = conversationId ? `/conversations/${conversationId}` : "/conversations";
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in") redirect(`/sign-in?redirect_url=${path}`);
  if (route.kind === "onboarding") redirect("/onboarding");
  if (route.kind === "error") {
    return (
      <>
        <h1 className="sr-only">Conversations</h1>
        <LoadError title="We couldn't load your conversations" message={route.message} />
      </>
    );
  }

  const me = route.viewer.account.id;
  const open = conversationId ?? null;
  return (
    <>
      <header className={cn("space-y-1", open && "hidden md:block")}>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Conversations</h1>
        <p className="text-muted-foreground">
          Your chats with clients, developers and your teams. Decisions happen here.
        </p>
      </header>
      {open ? <h1 className="sr-only md:hidden">Conversation</h1> : null}

      {open && !isConversationId(open) ? (
        <LoadError title="Conversation not found" message="That link isn't a valid conversation." />
      ) : (
        <ConversationsScreen myAccountId={me} open={open} />
      )}
    </>
  );
}
