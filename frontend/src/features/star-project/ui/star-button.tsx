"use client";

import { StarIcon } from "lucide-react";
import { useId } from "react";

import { starCountText } from "@/entities/project";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/shadcn/button";

import { useStar } from "../model/star-context";

/**
 * The client's Star toggle. A fixed width, so "Star" and "Starred" never shift
 * what sits beside it. On phones the count sits inside the button ("Star · 12")
 * instead of on the badge row; screen readers hear the full sentence.
 */
export function StarButton({ className }: { className?: string }) {
  const star = useStar();
  const id = useId();
  const mine = star.starred_by_me;
  return (
    <>
      <Button
        type="button"
        variant={mine ? "default" : "outline"}
        aria-pressed={mine}
        aria-describedby={id}
        aria-busy={star.sending || undefined}
        onClick={star.toggle}
        className={cn("min-h-11 flex-1 sm:min-h-9 sm:w-28 sm:flex-none", className)}
      >
        <StarIcon className={cn(mine && "fill-current")} aria-hidden />
        {mine ? "Starred" : "Star"}
        <span className="opacity-70 sm:hidden" aria-hidden>
          · {star.star_count}
        </span>
      </Button>
      <span id={id} className="sr-only">
        {starCountText(star)}
      </span>
    </>
  );
}

/** "Starred by you and 12 other clients", on the badge row above the button (tablet and up). */
export function StarCountLine({ className }: { className?: string }) {
  const star = useStar();
  return (
    <p role="status" className={cn("text-xs text-muted-foreground max-sm:hidden", className)}>
      {starCountText(star)}
    </p>
  );
}
