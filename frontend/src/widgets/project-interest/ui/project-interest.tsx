import type { Project } from "@/entities/project";
import { getInterestPanel } from "@/entities/interest";
import { authedServerApi } from "@/shared/api/server-client";

import { InterestCard } from "./interest-card";

/**
 * "Interested" on a developer's own project (NN-43): clients write to its team;
 * the team sees the requests sent to them. Client projects show nothing.
 */
export async function ProjectInterest({ project }: { project: Project }) {
  if (project.kind !== "developer") return null;
  const result = await getInterestPanel(authedServerApi, project.id);
  if (!result.ok && (result.error.code === "FORBIDDEN" || result.error.code === "NOT_FOUND")) return null;
  return (
    <InterestCard
      projectTitle={project.title}
      panel={result.ok ? result.data : null}
      loadError={result.ok ? null : result.error.message}
    />
  );
}
