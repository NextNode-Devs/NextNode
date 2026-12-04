import { cn } from "cn";
import type { ComponentProps } from "react";

import { Button } from "@/shared/ui/shadcn/button";

/** Deactivate: pumpkin (#FF8237) with dark text, for contrast (NN-48). */
export function DeactivateButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      className={cn("bg-pumpkin text-pumpkin-foreground hover:bg-pumpkin/90 focus-visible:ring-pumpkin/40", className)}
      {...props}
    />
  );
}

/** Delete: solid red with white text (NN-48). */
export function DeleteButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      className={cn("bg-danger text-danger-foreground hover:bg-danger/90 focus-visible:ring-danger/40", className)}
      {...props}
    />
  );
}
