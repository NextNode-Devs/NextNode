import type { ReactNode } from "react";

import { AppLayoutView } from "@/views/app-layout";

export default function Layout({ children }: { children: ReactNode }) {
  return <AppLayoutView>{children}</AppLayoutView>;
}
