import { DashboardSectionView } from "@/views/dashboard";

export const metadata = { title: "Dashboard" };

export default function Page({ params }: { params: Promise<{ section: string }> }) {
  return <DashboardSectionView section={params.then((p) => p.section)} />;
}
