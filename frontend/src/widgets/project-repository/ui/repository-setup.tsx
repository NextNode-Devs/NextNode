"use client";

import { ExternalLinkIcon, GitBranchIcon, LoaderCircleIcon } from "lucide-react";
import { useState, type FormEvent } from "react";

import {
  connectRepository,
  createRepository,
  getInstallUrl,
  rememberInstallState,
  repoNameProblem,
  type RepositoryPage,
} from "@/entities/repository";
import type { BrowserApi } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { FormField } from "@/shared/ui/molecules/form-field";
import { Button } from "@/shared/ui/shadcn/button";
import { Input } from "@/shared/ui/shadcn/input";

type Props = { api: BrowserApi; page: RepositoryPage; projectId: string; onChanged: () => void };

/** Getting the project onto GitHub: the client installs the app, then the Team Lead creates or connects the repository. */
export function RepositorySetup({ api, page, projectId, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [fullName, setFullName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const install = async () => {
    setBusy(true);
    const result = await getInstallUrl(api, projectId);
    setBusy(false);
    if (!result.ok) return toast({ title: "Couldn't start the GitHub install", description: result.error.message, tone: "error" });
    rememberInstallState(result.data.url);
    window.location.assign(result.data.url); // GitHub's own install screen; it sends you back here
  };

  const submit = async (event: FormEvent, mode: "create" | "connect") => {
    event.preventDefault();
    const issue = mode === "create" ? repoNameProblem(name) : fullName.includes("/") ? null : "Use owner/name, such as grace/booking-app.";
    setProblem(issue);
    if (issue) return;
    setBusy(true);
    const result = mode === "create" ? await createRepository(api, projectId, name) : await connectRepository(api, projectId, fullName.trim());
    setBusy(false);
    if (!result.ok) {
      const message = result.error.fields?.name?.[0] ?? result.error.fields?.full_name?.[0] ?? result.error.message;
      return setProblem(message);
    }
    toast({ title: mode === "create" ? "Repository created" : "Repository connected", description: "Team access follows once each developer accepts the NDA." });
    onChanged();
  };

  const can = (action: string) => page.actions.includes(action as never);

  if (can("install_app")) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          The project&apos;s code will live in <strong>your own GitHub account</strong>, not NextNode&apos;s. Install the NextNode
          app there and choose which repositories it may use. You can remove it any time in your GitHub settings.
        </p>
        <p className="text-xs text-muted-foreground">
          Tip: in your GitHub organisation&apos;s settings, turn on &quot;Require two-factor authentication&quot; for everyone.
        </p>
        <Button onClick={install} disabled={busy}>
          {busy ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : <ExternalLinkIcon aria-hidden />}
          Install the NextNode app on GitHub
        </Button>
      </div>
    );
  }

  if (can("create_repository")) {
    return (
      <form className="space-y-3" onSubmit={(event) => submit(event, "create")} noValidate>
        <p className="text-sm text-muted-foreground">
          Create the project&apos;s repository in <strong>{page.installation?.account_login}</strong> from the NextNode template: CI,
          a pull-request template, CODEOWNERS and protection on <code>main</code>.
        </p>
        <FormField id="repo-name" label="Repository name" required error={problem ?? undefined}>
          {(aria) => <Input {...aria} value={name} onChange={(e) => setName(e.target.value)} placeholder="booking-app" />}
        </FormField>
        <Button type="submit" disabled={busy}>
          {busy ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : <GitBranchIcon aria-hidden />}
          Create repository
        </Button>
      </form>
    );
  }

  if (can("connect_repository")) {
    return (
      <form className="space-y-3" onSubmit={(event) => submit(event, "connect")} noValidate>
        <p className="text-sm text-muted-foreground">
          {page.installation?.account_login} is a personal GitHub account, and GitHub doesn&apos;t let apps create repositories there.
          Ask the client to create an empty repository and allow the NextNode app on it, then connect it here.
        </p>
        <FormField id="repo-full-name" label="Repository (owner/name)" required error={problem ?? undefined}>
          {(aria) => <Input {...aria} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="grace/booking-app" />}
        </FormField>
        <Button type="submit" disabled={busy}>
          {busy ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : <GitBranchIcon aria-hidden />}
          Connect repository
        </Button>
      </form>
    );
  }

  return (
    <p className="text-sm text-muted-foreground">
      {page.installation?.active
        ? "The Team Lead sets up the repository next."
        : "Waiting for the NextNode app to be installed on GitHub, then the Team Lead sets up the repository."}
    </p>
  );
}
