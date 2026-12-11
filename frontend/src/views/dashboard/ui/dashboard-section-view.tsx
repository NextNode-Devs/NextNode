import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { SECTION_IDS, sectionFor, type SectionId } from "@/entities/viewer";
import { LoadError, LoadingCards } from "@/shared/ui/load-states";
import { DashboardPage, SECTION_ICONS } from "@/widgets/dashboard-shell";

import { loadAccount } from "../model/load-account";
import { SectionContent } from "./section-content";

/** One sidebar section of the dashboard (`/dashboard/<section>`). */
export function DashboardSectionView({ section }: { section: Promise<string> }) {
  return (
    <Suspense fallback={<LoadingCards count={2} label="Loading" />}>
      <Section section={section} />
    </Suspense>
  );
}

async function Section({ section }: { section: Promise<string> }) {
  const id = await section;
  // Conversations moved to their own page in the sidebar; keep old links working.
  if (id === "conversations") redirect("/conversations");
  if (!SECTION_IDS.includes(id as SectionId)) notFound();
  const loaded = await loadAccount(`/dashboard/${id}`);
  if (!loaded.ok) {
    return (
      <>
        <h1 className="sr-only">Dashboard</h1>
        <LoadError title="We couldn't load your dashboard" message={loaded.message} />
      </>
    );
  }
  const { account } = loaded;
  const spec = sectionFor(account.role, id);
  // A section this role doesn't have (a client's invitations): back to the overview.
  if (!spec) redirect("/dashboard");
  return (
    <DashboardPage title={spec.title} description={spec.description} icon={SECTION_ICONS[spec.id]}>
      <SectionContent id={spec.id} account={account} />
    </DashboardPage>
  );
}
