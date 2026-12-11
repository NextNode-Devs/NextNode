import type { ReactNode } from "react";

import { DashboardLayoutView } from "@/views/dashboard";

export default function Layout({ children }: { children: ReactNode }) {
  return <DashboardLayoutView>{children}</DashboardLayoutView>;
}
