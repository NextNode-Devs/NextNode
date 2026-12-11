import { JobDetailView } from "@/views/job-detail";

export const metadata = { title: "Job" };

export default function Page({ params }: PageProps<"/jobs/[jobId]">) {
  // Resolved inside the view's Suspense boundary, so the page shell renders at once.
  return <JobDetailView jobId={params.then((p) => p.jobId)} />;
}
