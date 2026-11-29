import { describe, expect, it } from "vitest";

import { browserEditorUrl, gettingStarted } from "./getting-started";
import type { RepositoryPage } from "./repository";

const page: RepositoryPage = {
  project_id: 5,
  viewer_role: "member",
  configured: true,
  installation: { account_login: "acme-org", account_type: "Organization", active: true },
  repository: {
    full_name: "acme-org/booking", html_url: "https://github.com/acme-org/booking", default_branch: "main",
    created_by_nextnode: true, connected: true, transfer_to: null, repo_admin: null,
  },
  project_state: "active",
  nda: { version: "draft-1", text: "To be defined", accepted: false, required: true },
  my_github_login: null,
  my_access: null,
  my_access_state: null,
  invitation_url: "https://github.com/acme-org/booking/invitations",
  my_first_pull_request_url: null,
  latest_preview: null,
  needs_github_login: true,
  activity: [],
  actions: [],
};

const done = (p: RepositoryPage) => gettingStarted(p)!.map((step) => step.done);

describe("gettingStarted", () => {
  it("is for the team only, once the repository is connected", () => {
    expect(gettingStarted({ ...page, viewer_role: "client" })).toBeNull();
    expect(gettingStarted({ ...page, repository: null })).toBeNull();
    expect(gettingStarted({ ...page, repository: { ...page.repository!, connected: false } })).toBeNull();
    expect(gettingStarted({ ...page, viewer_role: "lead" })).toHaveLength(4);
  });

  it("ticks each step from what NextNode and GitHub report", () => {
    expect(done(page)).toEqual([false, false, false, false]);
    expect(gettingStarted(page)![0].href).toBe("/developers/me/edit");

    const invited = { ...page, my_github_login: "bo-gh", nda: { ...page.nda, accepted: true }, my_access_state: "invited" as const };
    expect(done(invited)).toEqual([true, true, false, false]);
    expect(gettingStarted(invited)![2].href).toBe("https://github.com/acme-org/booking/invitations");
    expect(gettingStarted(invited)![3].href).toBeUndefined(); // not in the repository yet

    const joined = { ...invited, my_access_state: "joined" as const };
    expect(done(joined)).toEqual([true, true, true, false]);
    expect(gettingStarted(joined)![3].href).toBe(browserEditorUrl("acme-org/booking"));

    const firstPr = { ...joined, my_first_pull_request_url: "https://github.com/acme-org/booking/pull/4" };
    expect(done(firstPr)).toEqual([true, true, true, true]);
    expect(gettingStarted(firstPr)![3]).toMatchObject({ href: "https://github.com/acme-org/booking/pull/4", linkLabel: "See your pull request" });
  });

  it("opens github.dev, which needs nothing installed", () => {
    expect(browserEditorUrl("acme-org/booking")).toBe("https://github.dev/acme-org/booking");
  });
});
