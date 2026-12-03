import { StarIcon } from "lucide-react";

import { cn } from "@/shared/lib/utils";

/** A small grey count with a star: "12 client stars" on cards, "Starred by 12 clients" on the page. */
export function StarCount({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground", className)}>
      <StarIcon className="size-3 fill-current" aria-hidden />
      {text}
    </span>
  );
}
