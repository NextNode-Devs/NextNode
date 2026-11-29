import { CheckCircle2Icon, CircleAlertIcon, GitMergeIcon, InfoIcon, MonitorPlayIcon } from "lucide-react";

import type { RepoActivity } from "@/entities/repository";
import { formatMessageTime } from "@/shared/lib/format-date";

const ICON: Record<RepoActivity["kind"], typeof InfoIcon> = {
  ci: CheckCircle2Icon,
  pr_merged: GitMergeIcon,
  preview: MonitorPlayIcon,
  push: InfoIcon,
  access_changed_on_github: CircleAlertIcon,
  transferred: InfoIcon,
};

/** What GitHub reported, in plain words: tests, merged work and previews the client can open. */
export function RepositoryActivity({ activity }: { activity: RepoActivity[] }) {
  if (activity.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing yet. Test results, merged work and previews appear here.</p>;
  }
  return (
    <ul className="divide-y">
      {activity.map((item, index) => {
        const Icon = item.kind === "ci" && item.status === "failure" ? CircleAlertIcon : ICON[item.kind];
        const tone = item.status === "failure" ? "text-destructive" : item.status === "success" ? "text-success" : "text-muted-foreground";
        return (
          <li key={`${item.at}-${index}`} className="flex items-start gap-3 py-2.5">
            <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-hidden />
            <div className="min-w-0 flex-1">
              {item.url ? (
                <a className="text-sm font-medium underline-offset-2 hover:underline" href={item.url} target="_blank" rel="noreferrer">
                  {item.title}
                </a>
              ) : (
                <p className="text-sm font-medium">{item.title}</p>
              )}
              <p className="text-xs text-muted-foreground">{formatMessageTime(item.at)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
