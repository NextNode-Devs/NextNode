"use client";

import { useUser } from "@clerk/nextjs";
import { CircleCheckIcon, ImageUpIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";

import { useApiClient } from "@/shared/api/browser-client";
import { Button } from "@/shared/ui/shadcn/button";

import { syncAvatar } from "../api/sync-avatar";
import { AVATAR_LIMITS, avatarFileProblem } from "../model/avatar-file";

type Busy = "upload" | "remove" | "sync" | null;
type Outcome = { tone: "success" | "error"; text: string; retrySync?: boolean } | null;

/**
 * The signed-in user's profile picture. The image is stored by the sign-in
 * service (Clerk); NextNode then copies its address so the picture shows on
 * the portfolio. Both steps report what happened.
 */
export function AvatarSettings({ name }: { name: string }) {
  const { isLoaded, user } = useUser();
  const api = useApiClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  const sync = async (done: string) => {
    setBusy("sync");
    const result = await syncAvatar(api);
    setBusy(null);
    setOutcome(
      result.ok
        ? { tone: "success", text: done }
        : {
            tone: "error",
            text: `Your picture changed, but your portfolio isn't showing it yet. ${result.error.message}`,
            retrySync: true,
          },
    );
  };

  const change = async (file: File | null, done: string) => {
    if (!user) return;
    setBusy(file ? "upload" : "remove");
    setOutcome(null);
    try {
      await user.setProfileImage({ file });
      await user.reload();
    } catch {
      setBusy(null);
      setOutcome({ tone: "error", text: "We couldn't save your picture. Check your connection and try again." });
      return;
    }
    await sync(done);
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // choosing the same file again still counts as a change
    if (!file) return;
    const problem = avatarFileProblem(file);
    if (problem) return setOutcome({ tone: "error", text: problem });
    void change(file, "Picture updated. It now shows on your portfolio.");
  };

  if (!isLoaded) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading your picture…
      </p>
    );
  }
  if (!user) return <p className="text-sm text-muted-foreground">Sign in to change your picture.</p>;

  const working = busy !== null;
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase())
    .slice(0, 2)
    .join("");

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      {user.hasImage ? (
        // A remote image from the sign-in service; a plain img keeps it out of Next's image optimiser.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.imageUrl}
          alt="Your profile picture"
          className="size-24 shrink-0 rounded-2xl border object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label="No picture yet"
          className="flex size-24 shrink-0 items-center justify-center rounded-2xl bg-highlight/10 text-2xl font-semibold text-highlight ring-1 ring-highlight/20"
        >
          {initials || "?"}
        </div>
      )}

      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          PNG, JPEG, WebP or GIF, up to 10 MB. It shows on your portfolio and in your account menu.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={AVATAR_LIMITS.accept}
            onChange={onFile}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
          />
          <Button type="button" onClick={() => input.current?.click()} disabled={working}>
            {busy === "upload" || busy === "sync" ? (
              <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden />
            ) : (
              <ImageUpIcon aria-hidden />
            )}
            {busy === "upload"
              ? "Uploading…"
              : busy === "sync"
                ? "Updating…"
                : user.hasImage
                  ? "Change picture"
                  : "Upload a picture"}
          </Button>
          {user.hasImage ? (
            <Button
              type="button"
              variant="outline"
              disabled={working}
              onClick={() => void change(null, "Picture removed. Your initials show instead.")}
            >
              {busy === "remove" ? (
                <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <Trash2Icon aria-hidden />
              )}
              {busy === "remove" ? "Removing…" : "Remove"}
            </Button>
          ) : null}
        </div>
        <div aria-live="polite">
          {outcome ? (
            <div className="flex flex-wrap items-center gap-2">
              <p
                role={outcome.tone === "error" ? "alert" : "status"}
                className={
                  outcome.tone === "error"
                    ? "text-sm text-destructive"
                    : "flex items-center gap-1.5 text-sm text-success"
                }
              >
                {outcome.tone === "success" ? <CircleCheckIcon className="size-4" aria-hidden /> : null}
                {outcome.text}
              </p>
              {outcome.retrySync ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={working}
                  onClick={() => void sync("Your portfolio now shows your picture.")}
                >
                  Try again
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
