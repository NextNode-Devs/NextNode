"use client";

import { useClerk } from "@clerk/nextjs";
import { Loader2Icon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { Alert, AlertDescription } from "@/shared/ui/shadcn/alert";
import { Button } from "@/shared/ui/shadcn/button";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";
import { MotionDialog } from "@/shared/ui/organisms/motion-dialog";

import { deactivateAccount, deleteAccount, getAccountLifecycle } from "../api/account-api";
import {
  ACTION_TEXT,
  blockedReason,
  consequences,
  type AccountAction,
  type AccountLifecycle,
} from "../model/account-lifecycle";
import { DeactivateButton, DeleteButton } from "./account-buttons";

type SignOut = (options: { redirectUrl: string }) => Promise<unknown>;

type Props = {
  /** Which flow is open; null when none. */
  action: AccountAction | null;
  onClose: () => void;
  /** Injected in tests. */
  api?: BrowserApi;
  signOut?: SignOut;
};

/** Where each flow ends: sign in again to activate, or sign up as someone new. */
const AFTER: Record<AccountAction, string> = { deactivate: "/sign-in", delete: "/sign-up" };

const DONE: Record<AccountAction, string> = {
  deactivate: "Your account is deactivated. Signing you out…",
  delete: "Your account was deleted. Signing you out…",
};

/**
 * NN-48's two confirmations. The first pop-up says exactly what will happen
 * (from `GET /api/me/account/`); the second asks "Are you sure?". Confirming
 * signs the person out: to sign-in after deactivating, to sign-up after deleting.
 *
 * The pop-ups close *before* signing out. Next.js keeps a page's state when you
 * navigate away (`cacheComponents`), so a pop-up left open would come back,
 * still "Deactivating…", the next time this page is shown after signing in.
 */
export function AccountActionDialogs({ action, onClose, api, signOut }: Props) {
  if (action === null) return null;
  return <Flow key={action} action={action} onClose={onClose} api={api} signOut={signOut} />;
}

function Flow({ action, onClose, api: injected, signOut: injectedSignOut }: Props & { action: AccountAction }) {
  const browserApi = useApiClient();
  const clerk = useClerk();
  const api = injected ?? browserApi;
  const signOut: SignOut = injectedSignOut ?? ((options) => clerk.signOut(options));
  const text = ACTION_TEXT[action];
  const Primary = action === "deactivate" ? DeactivateButton : DeleteButton;

  const [preview, setPreview] = useState<AccountLifecycle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<"explain" | "confirm">("explain");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void getAccountLifecycle(api).then((result) => {
      if (!live) return;
      if (result.ok) setPreview(result.data);
      else setLoadError(result.error.message);
    });
    return () => {
      live = false;
    };
  }, [api]);

  const blocked = preview ? blockedReason(action, preview) : null;
  const close = () => {
    if (!sending) onClose();
  };

  const confirm = async () => {
    setSending(true);
    setError(null);
    const result = action === "deactivate" ? await deactivateAccount(api) : await deleteAccount(api);
    if (!result.ok) {
      setSending(false);
      setError(result.error.message);
      return;
    }
    onClose();
    toast({ tone: "info", title: DONE[action] });
    try {
      await signOut({ redirectUrl: AFTER[action] });
    } catch {
      window.location.assign(AFTER[action]); // the session may already be gone after deleting
    }
  };

  return (
    <>
      <MotionDialog
        open={step === "explain"}
        onOpenChange={(open) => (open ? undefined : close())}
        title={text.title}
        className="max-w-lg"
        footer={
          <>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Primary onClick={() => setStep("confirm")} disabled={!preview || Boolean(blocked)}>
              {text.next}
            </Primary>
          </>
        }
      >
        {loadError ? (
          <Alert variant="destructive" role="alert">
            <TriangleAlertIcon aria-hidden />
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : !preview ? (
          <div role="status" aria-label="Loading what happens" className="space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : blocked ? (
          <Alert role="alert">
            <TriangleAlertIcon aria-hidden />
            <AlertDescription>{blocked}</AlertDescription>
          </Alert>
        ) : (
          <ul className="list-disc space-y-2 pl-5 text-sm">
            {consequences(action, preview).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </MotionDialog>

      <MotionDialog
        open={step === "confirm"}
        onOpenChange={(open) => (open ? undefined : close())}
        title={text.confirmTitle}
        description={
          action === "deactivate"
            ? "You'll be signed out straight away. Sign in again any time to activate your account."
            : "This can't be undone. You'll be signed out and taken to sign-up."
        }
        footer={
          <>
            <Button variant="outline" onClick={close} disabled={sending}>
              Cancel
            </Button>
            <Primary onClick={() => void confirm()} disabled={sending}>
              {sending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
              {sending ? text.working : text.confirm}
            </Primary>
          </>
        }
      >
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </MotionDialog>
    </>
  );
}
