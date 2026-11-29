import { MonitorPlayIcon } from "lucide-react";

import type { RepositoryPage } from "@/entities/repository";
import { formatMessageTime } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/shadcn/button";

/** "Try the latest version": the newest preview deployment GitHub reported, for the client and the team. */
export function LatestPreview({ preview, className }: { preview: RepositoryPage["latest_preview"]; className?: string }) {
  if (!preview) return null;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className ?? ""}`}>
      <Button asChild size="sm">
        <a href={preview.url} target="_blank" rel="noreferrer">
          <MonitorPlayIcon aria-hidden data-icon="inline-start" />
          Try the latest version
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </Button>
      <span className="text-xs text-muted-foreground">Updated {formatMessageTime(preview.at)}</span>
    </div>
  );
}
