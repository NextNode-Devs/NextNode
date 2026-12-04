"use client";

import { CopyIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { copyText } from "@/shared/lib/copy-text";
import { toast } from "@/shared/lib/toast";
import { Button } from "@/shared/ui/shadcn/button";

type Props = Pick<ComponentProps<typeof Button>, "size" | "variant" | "disabled" | "className"> & {
  /** The full link, origin included. */
  url: string;
  /** The button's words, e.g. "Copy invite link". */
  label: string;
  /** The toast once it's copied, e.g. "Invite link copied". */
  copiedTitle: string;
  copiedDescription?: string;
  /** Told each time whether it worked, so the screen can select the link when it didn't. */
  onResult?: (copied: boolean) => void;
};

/**
 * Copies a link and says so in a toast (NN-49 #192). Used for invite links and
 * the shared portfolio link (NN-47). Show the link itself beside this button,
 * because some browsers refuse to copy.
 */
export function CopyLinkButton({ url, label, copiedTitle, copiedDescription, onResult, ...button }: Props) {
  const copy = async () => {
    const copied = await copyText(url);
    if (copied) {
      toast({ title: copiedTitle, description: copiedDescription, tone: "success" });
    } else {
      toast({ title: "Couldn't copy the link", description: "Select the link and copy it yourself.", tone: "error" });
    }
    onResult?.(copied);
  };
  return (
    <Button type="button" size="sm" {...button} onClick={() => void copy()}>
      <CopyIcon aria-hidden data-icon="inline-start" />
      {label}
    </Button>
  );
}
