import { BellRingIcon, CircleCheckIcon } from "lucide-react";
import Link from "next/link";

import { ProjectRoleBadge, type AttentionItem } from "@/entities/project";
import { Button } from "@/shared/ui/shadcn/button";

/** "Needs attention": what's waiting on the viewer, each with a link to where they deal with it. */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CircleCheckIcon className="size-4 shrink-0 text-success" aria-hidden />
        Nothing needs your attention right now.
      </p>
    );
  }
  return (
    <ul aria-label="Needs attention" className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <span className="flex min-w-0 items-start gap-2">
            <BellRingIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 space-y-1 text-sm break-words">
              <span className="flex flex-wrap items-center gap-1.5 font-medium">
                {item.project_title}
                {item.role ? <ProjectRoleBadge role={item.role} /> : null}
              </span>
              <span className="block text-muted-foreground">{item.text}</span>
            </span>
          </span>
          <Button asChild size="sm">
            <Link href={item.link} aria-label={`${item.action_label}: ${item.project_title}`}>
              {item.action_label}
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
