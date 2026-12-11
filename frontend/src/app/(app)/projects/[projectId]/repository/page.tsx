import { ProjectRepositoryView } from "@/views/project-repository";

export const metadata = { title: "Code and repository" };

export default function Page({ params }: PageProps<"/projects/[projectId]/repository">) {
  // Resolved inside the view's Suspense boundary, so the page shell renders at once.
  return <ProjectRepositoryView projectId={params.then((p) => p.projectId)} />;
}
