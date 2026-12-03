"use client";

import { CircleCheckIcon, MailIcon, TriangleAlertIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_CATEGORIES,
  saveNotificationSettings,
  type Channel,
  type NotificationAudience,
  type NotificationCategory,
  type NotificationSettings,
} from "@/entities/notification";
import { useApiClient } from "@/shared/api/browser-client";
import type { ApiError } from "@/shared/api/types";
import { PrototypeBadge } from "@/shared/ui/molecules/prototype-badge";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";
import { Switch } from "@/shared/ui/shadcn/switch";

import { useBrowserPermission } from "../model/use-browser-permission";
import { BrowserAlerts } from "./browser-alerts";

const CHANNELS: readonly { id: Channel; label: string }[] = [
  { id: "in_app", label: "In the app" },
  { id: "email", label: "Email" },
];

type Props = { initial: NotificationSettings; audience: NotificationAudience };
type Outcome = { kind: "saved" } | { kind: "failed"; error: ApiError } | null;

const same = (a: NotificationSettings, b: NotificationSettings) =>
  NOTIFICATION_CATEGORIES.every(({ id }) => a[id].in_app === b[id].in_app && a[id].email === b[id].email);

const failureText = (error: ApiError) =>
  error.code === "UNAUTHENTICATED" ? "Your session has ended. Sign in again, then try once more." : error.message;

/**
 * Which notifications arrive (NN-19, A3 #177). The in-app choice is applied by
 * the server; the email choice is kept, but nothing is emailed yet, and the
 * page says so.
 */
export function NotificationSettingsForm({ initial, audience }: Props) {
  const id = useId();
  const [saved, setSaved] = useState(initial);
  const [settings, setSettings] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const api = useApiClient();
  const permission = useBrowserPermission();
  const changed = !same(settings, saved);

  const change = (next: NotificationSettings) => {
    setSettings(next);
    setOutcome(null);
  };
  const set = (category: NotificationCategory, channel: Channel, on: boolean) =>
    change({ ...settings, [category]: { ...settings[category], [channel]: on } });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setOutcome(null);
    const result = await saveNotificationSettings(api, settings);
    setSaving(false);
    if (!result.ok) return setOutcome({ kind: "failed", error: result.error });
    setSaved(result.data);
    setSettings(result.data);
    setOutcome({ kind: "saved" });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-4" aria-label="Notification settings" aria-busy={saving}>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              <h2>What you hear about</h2>
            </CardTitle>
            <CardDescription>Choose what shows under the bell, and what you&apos;d like by email.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p id={`${id}-email`} className="flex items-start gap-2 rounded-lg border bg-muted/50 p-3 text-sm">
              <MailIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                <strong className="font-medium">NextNode doesn&apos;t send emails yet.</strong> We save your email choices,
                but for now notifications only show in the app.
              </span>
            </p>
            <ul className="divide-y">
              {NOTIFICATION_CATEGORIES.map((category) => {
                const error = outcome?.kind === "failed" ? outcome.error.fields?.[category.id]?.[0] : undefined;
                const errorId = `${id}-${category.id}-error`;
                return (
                  <li key={category.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 id={`${id}-${category.id}`} className="text-sm font-medium">
                        {category.label}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {(audience === "client" && category.clientDescription) || category.description}
                      </p>
                      {error ? (
                        <p id={errorId} className="text-sm text-destructive">
                          {error}
                        </p>
                      ) : null}
                    </div>
                    <div role="group" aria-labelledby={`${id}-${category.id}`} className="flex shrink-0 gap-6">
                      {CHANNELS.map((channel) => {
                        const switchId = `${id}-${category.id}-${channel.id}`;
                        const describedBy = [channel.id === "email" && `${id}-email`, error && errorId].filter(Boolean);
                        return (
                          <span key={channel.id} className="flex min-h-9 items-center gap-2">
                            <Switch
                              id={switchId}
                              checked={settings[category.id][channel.id]}
                              onCheckedChange={(on) => set(category.id, channel.id, on)}
                              disabled={saving}
                              aria-label={`${category.label}: ${channel.label}`}
                              aria-describedby={describedBy.join(" ") || undefined}
                              aria-invalid={error ? true : undefined}
                            />
                            <label htmlFor={switchId} className="text-sm" aria-hidden>
                              {channel.label}
                            </label>
                          </span>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        {outcome?.kind === "failed" ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>Your settings weren&apos;t saved. {failureText(outcome.error)}</span>
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {/* aria-disabled, not disabled: the button keeps the keyboard's place while it saves. */}
          <Button type="submit" aria-disabled={saving}>
            {saving ? "Saving…" : "Save settings"}
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={() => change(DEFAULT_NOTIFICATION_SETTINGS)}>
            Reset to defaults
          </Button>
          <p role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {outcome?.kind === "saved" ? (
              <>
                <CircleCheckIcon className="size-4 text-success" aria-hidden />
                Settings saved.
              </>
            ) : changed && !saving ? (
              "You have changes to save."
            ) : null}
          </p>
        </div>
      </form>
      {/* Outside the form: nothing here is saved with the settings. */}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <h2>Alerts in this browser</h2>
            <PrototypeBadge label="Planned" />
          </CardTitle>
          <CardDescription>
            Alerts outside this tab aren&apos;t built yet, so NextNode doesn&apos;t send any. This shows what your browser
            allows.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BrowserAlerts permission={permission} />
        </CardContent>
      </Card>
    </div>
  );
}
