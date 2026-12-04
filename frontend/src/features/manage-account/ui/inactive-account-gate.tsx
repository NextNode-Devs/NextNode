"use client";

import { useAuth, useClerk } from "@clerk/nextjs";
import { Loader2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import type { Viewer } from "@/entities/viewer";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import type { AccountStatus } from "@/shared/lib/account-status";
import { toast } from "@/shared/lib/toast";
import { Button } from "@/shared/ui/shadcn/button";
import { MotionDialog } from "@/shared/ui/organisms/motion-dialog";

import { activateAccount } from "../api/account-api";

type SignOut = (options: { redirectUrl: string }) => Promise<unknown>;

/** Set just before the reload that follows activating, so the welcome shows after it. */
const ACTIVATED_KEY = "nextnode:account-activated";

function reloadPage() {
  window.location.reload();
}

type Props = {
  /** Injected in tests. */
  api?: BrowserApi;
  signOut?: SignOut;
  signedIn?: boolean;
  reload?: () => void;
};

/**
 * NN-48 (#191): after a deactivated person signs in, NextNode asks "Your
 * account is deactivated. Do you want to activate it?" before anything else.
 * Yes activates it and continues; No signs them out to sign-in again. The pop-up
 * can't be dismissed, and the API refuses everything else meanwhile (403).
 *
 * Activating reloads the page: everything that loaded while the account was
 * deactivated (the conversation list, the live connection behind the
 * Online/Offline icon) failed with 403 and would otherwise stay failed.
 */
export function InactiveAccountGate(props: Props) {
  const { isSignedIn } = useAuth();
  const signedIn = props.signedIn ?? Boolean(isSignedIn);
  return signedIn ? <Gate {...props} /> : null;
}

function Gate({ api: injected, signOut: injectedSignOut, reload = reloadPage }: Props) {
  const browserApi = useApiClient();
  const clerk = useClerk();
  const api = injected ?? browserApi;
  const signOut: SignOut = injectedSignOut ?? ((options) => clerk.signOut(options));
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [busy, setBusy] = useState<"activate" | "leave" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(ACTIVATED_KEY)) {
        window.sessionStorage.removeItem(ACTIVATED_KEY);
        toast({ tone: "success", title: "Welcome back", description: "Your account is active again." });
      }
    } catch {
      // Storage blocked: skip the welcome, nothing else depends on it.
    }
  }, []);

  useEffect(() => {
    let live = true;
    void api.get<Viewer>("/api/me/").then((result) => {
      if (live && result.ok && result.data.account) setStatus(result.data.account.status ?? "active");
    });
    return () => {
      live = false;
    };
  }, [api]);

  const leave = async (to: string) => {
    setBusy("leave");
    await signOut({ redirectUrl: to }).catch(() => window.location.assign(to));
  };

  const activate = async () => {
    setBusy("activate");
    setError(null);
    const result = await activateAccount(api);
    if (!result.ok) {
      setBusy(null);
      setError(result.error.message);
      return;
    }
    try {
      window.sessionStorage.setItem(ACTIVATED_KEY, "1");
    } catch {
      // Storage blocked: the reload still happens, just without the welcome.
    }
    reload(); // keeps "Activating…" until the page comes back
  };

  if (status === "deleted") {
    return (
      <MotionDialog
        open
        dismissible={false}
        onOpenChange={() => undefined}
        title="This account was deleted"
        description="Your NextNode account no longer exists. Sign out to create a new one."
        footer={
          <Button onClick={() => void leave("/sign-up")} disabled={busy !== null}>
            Sign out
          </Button>
        }
      />
    );
  }

  return (
    <MotionDialog
      open={status === "inactive"}
      dismissible={false}
      onOpenChange={() => undefined}
      title="Your account is deactivated"
      description="Do you want to activate your account? Your profile and projects become visible again, and people can contact you."
      footer={
        <>
          <Button variant="outline" onClick={() => void leave("/sign-in")} disabled={busy !== null}>
            {busy === "leave" ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            No, sign out
          </Button>
          <Button onClick={() => void activate()} disabled={busy !== null}>
            {busy === "activate" ? (
              <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden />
            ) : null}
            {busy === "activate" ? "Activating…" : "Yes, activate"}
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </MotionDialog>
  );
}
