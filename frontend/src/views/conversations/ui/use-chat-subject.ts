"use client";

import { useEffect, useState } from "react";

import { getConversation, type Conversation } from "@/entities/conversation";
import { getInterest } from "@/entities/interest";
import { getLeadCandidacy } from "@/entities/lead-candidacy";
import { getProject, type Project } from "@/entities/project";
import { getTeamCandidacy } from "@/entities/team";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";

export type ChatSubject =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; conversation: Conversation; project: Project | null };

/** The project a conversation is about, from what it's attached to; null for a test chat. */
async function projectIdOf(api: BrowserApi, conversation: Conversation): Promise<number | null> {
  const id = conversation.subject_id;
  switch (conversation.subject_kind) {
    case "project_workspace":
      return Number(id);
    case "lead_application":
    case "lead_invitation": {
      const result = await getLeadCandidacy(api, id);
      return result.ok ? result.data.project_id : null;
    }
    case "team_candidacy": {
      const result = await getTeamCandidacy(api, id);
      return result.ok ? result.data.project_id : null;
    }
    case "project_interest": {
      const result = await getInterest(api, Number(id));
      return result.ok ? result.data.project_id : null;
    }
    default:
      return null;
  }
}

/** The open conversation and its project, for the details beside the chat. */
export function useChatSubject(conversationId: string): ChatSubject {
  const api = useApiClient();
  const [state, setState] = useState<ChatSubject>({ status: "loading" });
  useEffect(() => {
    let live = true;
    void (async () => {
      const conversation = await getConversation(api, conversationId);
      if (!conversation.ok) {
        if (live) setState({ status: "error", message: conversation.error.message });
        return;
      }
      const projectId = await projectIdOf(api, conversation.data);
      const project = projectId === null ? null : await getProject(api, projectId);
      if (live)
        setState({ status: "ready", conversation: conversation.data, project: project?.ok ? project.data : null });
    })();
    return () => {
      live = false;
    };
  }, [api, conversationId]);
  return state;
}
