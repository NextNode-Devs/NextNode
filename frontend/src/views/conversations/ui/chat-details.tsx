"use client";

import { FileLockIcon, FolderOpenIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { statusLabelOf, SUBJECT_LABEL } from "@/entities/conversation";
import { projectHref, StatusBadge, TechStack } from "@/entities/project";
import { formatCalendarDate } from "@/shared/lib/format-date";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/shadcn/tabs";
import { RequirementDocuments } from "@/widgets/requirement-documents";

import { useChatSubject } from "./use-chat-subject";

/**
 * Beside the full-screen chat: the project's files (for the people allowed to
 * read them), who is in the conversation, and what the project is.
 */
export function ChatDetails({ conversationId, myAccountId }: { conversationId: string; myAccountId: number }) {
  const subject = useChatSubject(conversationId);

  if (subject.status === "loading") {
    return (
      <div role="status" aria-label="Loading details" className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (subject.status === "error") {
    return (
      <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden /> {subject.message}
      </p>
    );
  }

  const { conversation, project } = subject;
  return (
    <Tabs defaultValue="files" className="min-h-0 gap-3">
      <TabsList className="h-auto! w-fit">
        <TabsTrigger value="files" className="h-auto! px-3 py-1">
          Files
        </TabsTrigger>
        <TabsTrigger value="people" className="h-auto! px-3 py-1">
          People
        </TabsTrigger>
        <TabsTrigger value="project" className="h-auto! px-3 py-1">
          Project
        </TabsTrigger>
      </TabsList>

      <TabsContent value="files" className="min-h-0 overflow-y-auto">
        {project?.viewer.can_read_documents ? (
          <RequirementDocuments projectId={project.id} canUpload={project.viewer.can_upload_documents} />
        ) : (
          <Note icon={project ? FileLockIcon : FolderOpenIcon}>
            {project
              ? "The project's files are private to the client, the Team Lead and the team. You'll see them here once you're on it."
              : "This chat isn't about a project, so there are no files."}
          </Note>
        )}
      </TabsContent>

      <TabsContent value="people" className="min-h-0 overflow-y-auto">
        <ul className="divide-y rounded-lg border">
          {conversation.participants.map((person) => (
            <li key={person.account_id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
              <span className="truncate font-medium">{person.display_name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {person.account_id === myAccountId ? "You" : (statusLabelOf(person) ?? "")}
              </span>
            </li>
          ))}
        </ul>
      </TabsContent>

      <TabsContent value="project" className="min-h-0 space-y-3 overflow-y-auto text-sm">
        <p className="text-muted-foreground">{SUBJECT_LABEL[conversation.subject_kind]}</p>
        {project ? (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-start justify-between gap-2">
              <Link href={projectHref(project.id)} className="font-medium underline-offset-4 hover:underline">
                {project.title}
              </Link>
              <StatusBadge status={project.status} />
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
              <dt className="text-muted-foreground">Client</dt>
              <dd>{project.kind === "client" ? project.owner.display_name : "Developer project"}</dd>
              <dt className="text-muted-foreground">Team Lead</dt>
              <dd>{project.lead?.display_name ?? "Not hired yet"}</dd>
              <dt className="text-muted-foreground">Delivery</dt>
              <dd>{formatCalendarDate(project.target_delivery_date)}</dd>
            </dl>
            <TechStack tech={project.tech_stack} forClient={project.kind === "client"} />
          </div>
        ) : (
          <Note icon={FolderOpenIcon}>This chat isn&apos;t about a project.</Note>
        )}
      </TabsContent>
    </Tabs>
  );
}

function Note({ icon: Icon, children }: { icon: typeof FileLockIcon; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
