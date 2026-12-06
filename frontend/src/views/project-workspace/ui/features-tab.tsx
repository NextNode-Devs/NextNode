import { ListChecksIcon } from "lucide-react";
import Link from "next/link";

import type { Project } from "@/entities/project";
import { StateCard } from "@/shared/ui/molecules/state-card";
import { Button } from "@/shared/ui/shadcn/button";
import { FeatureChangesBoard } from "@/widgets/feature-changes";

/**
 * NN-46 (#189): requirement changes after the offer is signed, on client
 * projects only. Real data; the server decides who sees and does what.
 */
export function FeaturesTab({ project }: { project: Project }) {
  if (project.kind !== "client") {
    return (
      <StateCard
        icon={<ListChecksIcon aria-hidden />}
        title="Feature changes are for client projects"
        message="A client asks for changes after signing the Team Lead's offer. A developer's own project has no offer; agree changes in the team chat."
        action={
          <Button asChild variant="outline">
            <Link href={`/projects/${project.id}`}>Back to the overview</Link>
          </Button>
        }
      />
    );
  }
  return <FeatureChangesBoard projectId={project.id} />;
}
