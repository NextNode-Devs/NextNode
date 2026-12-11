import { Suspense } from "react";

import { GitHubSetupView } from "@/views/github-setup";

export const metadata = { title: "Connecting GitHub" };

async function Setup({ searchParams }: { searchParams: PageProps<"/github/setup">["searchParams"] }) {
  const query = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;
  return <GitHubSetupView installationId={one(query.installation_id)} state={one(query.state)} />;
}

export default function Page({ searchParams }: PageProps<"/github/setup">) {
  return (
    <Suspense fallback={null}>
      <Setup searchParams={searchParams} />
    </Suspense>
  );
}
