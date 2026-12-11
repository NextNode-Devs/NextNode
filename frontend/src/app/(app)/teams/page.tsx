import { TeamsView } from "@/views/teams";

export const metadata = { title: "Teams" };

export default function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  return <TeamsView tab={searchParams.then((p) => (typeof p.tab === "string" ? p.tab : undefined))} />;
}
