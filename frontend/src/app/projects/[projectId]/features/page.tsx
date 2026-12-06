import { ProjectWorkspaceView } from "@/views/project-workspace";

export const metadata = { title: "Features" };

export default function Page({ params }: PageProps<"/projects/[projectId]/features">) {
  // Resolved inside the view's Suspense boundary, so the page shell renders at once.
  return <ProjectWorkspaceView projectId={params.then((p) => p.projectId)} tab="features" />;
}
