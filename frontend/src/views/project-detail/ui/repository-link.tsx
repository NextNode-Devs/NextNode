import { GitBranchIcon } from "lucide-react";
import Link from "next/link";

import type { Project } from "@/entities/project";
import { RepositorySnapshot } from "@/widgets/project-repository";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";

/** The project's code on GitHub (#199), for its client and team. */
export function RepositoryLink({ project }: { project: Project }) {
  const { is_owner, is_lead, is_member } = project.viewer;
  if (!(is_owner || is_lead || is_member)) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          <h2>Code and repository</h2>
        </CardTitle>
        <CardDescription>
          {is_owner && project.kind === "client"
            ? "Your code lives in your own GitHub account. Connect it here."
            : "The project's GitHub repository, your getting-started steps, and test results."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <RepositorySnapshot projectId={project.id} />
        <Button asChild variant="outline" className="w-full">
          <Link href={`/projects/${project.id}/repository`}>
            <GitBranchIcon aria-hidden data-icon="inline-start" />
            Open code and repository
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
