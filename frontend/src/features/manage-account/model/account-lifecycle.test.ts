import { describe, expect, it } from "vitest";

import { blockedReason, consequences, type AccountLifecycle } from "./account-lifecycle";

const preview = (overrides: Partial<AccountLifecycle> = {}): AccountLifecycle => ({
  status: "active",
  role: "developer",
  can_deactivate: true,
  can_delete: true,
  blocked_by: [],
  led_developer_projects: [],
  teams: [],
  certificate_count: 0,
  ...overrides,
});

describe("consequences", () => {
  it("explains deactivating: signed out, hidden, contactable again after activating", () => {
    const lines = consequences("deactivate", preview()).join(" ");
    expect(lines).toMatch(/signs you out until you activate/);
    expect(lines).toMatch(/others can't see your profile/);
    expect(lines).toMatch(/marked “Deactivated”/);
    expect(lines).not.toMatch(/Assistant Lead/);
  });

  it("mentions the activity check on projects the person leads", () => {
    const led = [{ project_id: 4, title: "Habit tracker", role: "lead" }];
    const lines = consequences("deactivate", preview({ led_developer_projects: led })).join(" ");
    expect(lines).toMatch(/you lead \(“Habit tracker”\).*Assistant Lead.*7 days/);
  });

  it("explains deleting: what goes, which teams it leaves, what is kept as NextNode User", () => {
    const teams = [{ project_id: 4, title: "Habit tracker", role: "member" }];
    const lines = consequences("delete", preview({ teams, certificate_count: 2 })).join(" ");
    expect(lines).toMatch(/can't be undone/);
    expect(lines).toMatch(/2 certificates/);
    expect(lines).toMatch(/You leave your team \(“Habit tracker”\); a spot opens/);
    expect(lines).toMatch(/messages, payments, offers and signed agreements.*“NextNode User”/);
  });

  it("words a client's profile without a portfolio", () => {
    expect(consequences("delete", preview({ role: "client" }))[0]).toMatch(/client profile \(company name and industry\)/);
  });
});

describe("blockedReason", () => {
  it("names the unfinished client projects, or nothing", () => {
    expect(blockedReason("delete", preview())).toBeNull();
    const blocked = preview({ blocked_by: [{ project_id: 9, title: "Shop", role: "client" }] });
    expect(blockedReason("delete", blocked)).toBe(
      "You can't delete your account while you're on a client project that isn't finished: “Shop”. Finish the project first.",
    );
  });
});
