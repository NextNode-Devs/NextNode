"use client";

import { ExternalLinkIcon, Link2OffIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState, type RefObject } from "react";

import { sharedPortfolioPath } from "@/entities/developer";
import { formatMessageTime } from "@/shared/lib/format-date";
import { useHydrated } from "@/shared/lib/use-hydrated";
import { CopyLinkButton } from "@/shared/ui/molecules/copy-link-button";
import { Button } from "@/shared/ui/shadcn/button";
import { Input } from "@/shared/ui/shadcn/input";

import { ConfirmDialog } from "./confirm-dialog";

type Props = {
  token: string;
  createdAt: string | null;
  /** Makes a new link (the old one stops). Resolves whether it worked. */
  onNew: () => Promise<boolean>;
  /** Turns the link off. Resolves whether it worked. */
  onRevoke: () => Promise<boolean>;
  /** The link field, so the card can move focus to it after making a link. */
  linkRef: RefObject<HTMLInputElement | null>;
};

/** The live link: shown in full (some browsers refuse to copy), copy, preview, replace, turn off. */
export function ShareLinkDetails({ token, createdAt, onNew, onRevoke, linkRef }: Props) {
  const ids = useId();
  const hydrated = useHydrated();
  const [copyFailed, setCopyFailed] = useState(false);
  const path = sharedPortfolioPath(token);
  // The origin exists only in the browser; before hydration the path is shown.
  const url = hydrated ? `${window.location.origin}${path}` : path;

  const onCopyResult = (copied: boolean) => {
    setCopyFailed(!copied);
    if (!copied) linkRef.current?.select();
  };

  return (
    <div className="space-y-2">
      <label htmlFor={`${ids}-url`} className="font-medium">
        Your share link
      </label>
      <Input
        ref={linkRef}
        id={`${ids}-url`}
        readOnly
        value={url}
        aria-describedby={`${ids}-since${copyFailed ? ` ${ids}-copy-error` : ""}`}
        onFocus={(event) => event.currentTarget.select()}
      />
      <p id={`${ids}-since`} className="text-muted-foreground">
        {createdAt ? `Made ${formatMessageTime(createdAt)} ET. ` : ""}
        It works until you turn it off or make a new one.
      </p>
      {copyFailed ? (
        <p id={`${ids}-copy-error`} role="alert" className="flex items-start gap-1.5 text-destructive">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          Copying didn&apos;t work here. The link is selected: copy it with your keyboard.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <CopyLinkButton
          url={url}
          label="Copy link"
          copiedTitle="Portfolio link copied"
          copiedDescription="Anyone with this link can view your portfolio."
          onResult={onCopyResult}
        />
        <Button asChild size="sm" variant="outline">
          <Link href={path} target="_blank" rel="noopener noreferrer">
            <ExternalLinkIcon aria-hidden data-icon="inline-start" />
            Preview
            <span className="sr-only"> what others see (opens in a new tab)</span>
          </Link>
        </Button>
        <ConfirmDialog
          trigger={
            <Button size="sm" variant="outline">
              <RefreshCwIcon aria-hidden data-icon="inline-start" />
              Make a new link
            </Button>
          }
          title="Make a new share link?"
          description="Your current link stops working straight away."
          note="Anyone you sent the current link to will need the new one."
          confirmLabel="Make new link"
          onConfirm={onNew}
        />
        <ConfirmDialog
          trigger={
            <Button size="sm" variant="ghost">
              <Link2OffIcon aria-hidden data-icon="inline-start" />
              Turn off link
            </Button>
          }
          title="Turn off your share link?"
          description="Nobody will be able to open your portfolio with it."
          note="People who open it will see that the link no longer works. You can make a new link at any time."
          confirmLabel="Turn off link"
          destructive
          onConfirm={onRevoke}
        />
      </div>
    </div>
  );
}
