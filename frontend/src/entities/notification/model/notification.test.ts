import { BellIcon } from "lucide-react";
import { describe, expect, it } from "vitest";

import type { BrowserApi } from "@/shared/api/browser-client";

import { listNotifications } from "../api/notifications-api";
import { NOTIFICATION_CREATED, parseNotificationCreated } from "./frames";
import {
  bellLabel,
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_CATEGORIES,
  parseNotification,
  safeLink,
  type AppNotification,
} from "./notification";
import { presentNotification } from "./present";

const ITEM: AppNotification = {
  id: 7,
  category: "projects",
  kind: "milestone_submitted",
  title: "Ready for your check",
  body: "Milestone 2 of Clinic booking app is ready.",
  link: "/projects/4/milestones",
  created_at: "2026-11-30T15:10:00Z",
  read: false,
};

describe("notifications", () => {
  it("names the bell with its count, said plainly", () => {
    expect(bellLabel(null)).toBe("Notifications");
    expect(bellLabel(0)).toBe("Notifications, none unread");
    expect(bellLabel(3)).toBe("Notifications, 3 unread");
  });

  it("has a default for every category", () => {
    for (const { id } of NOTIFICATION_CATEGORIES) expect(DEFAULT_NOTIFICATION_SETTINGS[id]).toBeDefined();
  });

  it("follows only paths inside NextNode", () => {
    expect(safeLink("/projects/4/milestones?tab=1#x")).toBe("/projects/4/milestones?tab=1#x");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/a\n/b", "", null, 4]) {
      expect(safeLink(bad)).toBeNull();
    }
  });

  it("reads a pushed frame, and ignores one without a notification", () => {
    expect(parseNotificationCreated({ type: NOTIFICATION_CREATED, notification: ITEM })).toEqual(ITEM);
    expect(parseNotificationCreated({ type: NOTIFICATION_CREATED })).toBeNull();
    expect(parseNotification({ title: "No id" })).toBeNull();
    expect(parseNotification({ id: 1, link: "//evil.example" })).toMatchObject({ id: 1, title: "", link: null, read: false });
  });

  it("lists what it can read and keeps the server's unread count", async () => {
    const api = {
      get: async () => ({ ok: true, data: { results: [ITEM, { broken: true }], unread_count: 80 } }),
    } as unknown as BrowserApi;
    expect(await listNotifications(api)).toEqual({ ok: true, data: { results: [ITEM], unread_count: 80 } });
  });
});

describe("presentNotification", () => {
  it("shows a known kind with the server's words", () => {
    const shown = presentNotification(ITEM);
    expect(shown).toMatchObject({ title: ITEM.title, body: ITEM.body, categoryLabel: "Projects" });
    expect(shown.Icon).not.toBe(BellIcon);
  });

  it.each([
    ["interest_request", "hiring", "Grace is interested in Pet finder"],
    ["interest_accepted", "hiring", "Your request about Pet finder was accepted"],
    ["interest_declined", "hiring", "Your request about Pet finder was declined"],
    ["interest_lead_requested", "hiring", "You were added to a conversation about Pet finder"],
    ["handover_offered", "projects", "Pet finder is ready to hand over to you"],
    ["handover_accepted", "projects", "Pet finder is now a client project"],
    ["handover_declined", "projects", "The handover of Pet finder was declined"],
    ["handover_withdrawn", "projects", "The handover of Pet finder was withdrawn"],
    ["feature_change", "projects", "A feature changed on Pet finder"],
    ["activity_check", "team", "Is Pet finder still active?"],
  ])("shows %s with its own icon and the server's words, to both roles", (kind, category, title) => {
    for (const audience of ["client", "developer"] as const) {
      const shown = presentNotification({ ...ITEM, kind, category, title }, audience);
      expect(shown).toMatchObject({ title, body: ITEM.body });
      expect(shown.Icon).not.toBe(BellIcon);
    }
  });

  it("gives an unknown kind a general title and the bell icon", () => {
    expect(presentNotification({ ...ITEM, kind: "from_the_future", title: "x_y_z" })).toMatchObject({
      title: "Project update",
      body: ITEM.body,
      Icon: BellIcon,
    });
    expect(presentNotification({ ...ITEM, kind: "constructor", category: "toString" })).toMatchObject({
      title: "New notification",
      categoryLabel: "NextNode",
      Icon: BellIcon,
    });
  });

  it("never shows a blank title", () => {
    expect(presentNotification({ ...ITEM, title: "  " }).title).toBe("Project update");
  });

  it("says 'code link' to clients and 'repository' to developers", () => {
    const repo = {
      ...ITEM,
      category: "team",
      kind: "repo_admin_changed",
      title: "New repository admin",
      body: "Ada now manages the repository for Clinic booking app.",
    };
    expect(presentNotification(repo, "developer")).toMatchObject({ title: repo.title, body: repo.body });
    expect(presentNotification(repo, "client")).toMatchObject({
      title: "Someone new looks after your code link",
      body: "Ada now manages the code link for Clinic booking app.",
    });
    expect(
      presentNotification({ ...repo, kind: "repo_access_requested", title: "Add @ada to the repository" }, "client").title,
    ).toBe("Add @ada to your code link");
  });
});
