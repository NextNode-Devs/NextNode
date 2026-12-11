import { EyeIcon, PencilIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import type { Account, SectionId } from "@/entities/viewer";
import { LoadingCards } from "@/shared/ui/load-states";
import { Button } from "@/shared/ui/shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/shadcn/card";
import { MyLeadCandidacies } from "@/widgets/my-lead-candidacies";
import { MyProjects } from "@/widgets/my-projects";
import { TeamCandidacies } from "@/widgets/team-candidacies";

/** What each dashboard section page shows, for this account. */
export function SectionContent({ id, account }: { id: SectionId; account: Account }) {
  const lead = (show: "all" | "application" | "invitation") => (
    <Suspense fallback={<LoadingCards count={1} label="Loading" />}>
      <MyLeadCandidacies role={account.role} show={show} />
    </Suspense>
  );
  const team = (show: "applications" | "invitations") => (
    <Suspense fallback={<LoadingCards count={1} label="Loading" />}>
      <TeamCandidacies show={show} />
    </Suspense>
  );
  switch (id) {
    case "my-projects":
      return (
        <Panel>
          <Suspense fallback={<LoadingCards count={2} label="Loading your projects" />}>
            <MyProjects role={account.role} />
          </Suspense>
        </Panel>
      );
    // A client sees Hire Lead's applicants and invitees together. A developer sees
    // invitations and applications apart: to lead a project (#4) and to join a team (#5).
    case "applications":
      return account.role === "client" ? (
        <Panel>{lead("all")}</Panel>
      ) : (
        <TwoLists lead={lead("application")} team={team("applications")} />
      );
    case "invitations":
      return <TwoLists lead={lead("invitation")} team={team("invitations")} />;
    case "portfolio":
      return <PortfolioSection />;
  }
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Two halves side by side from `lg` up, stacked below. */
function TwoLists({ lead, team }: { lead: ReactNode; team: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-base">To lead a project</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>{lead}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-base">To join a team</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>{team}</CardContent>
      </Card>
    </div>
  );
}

/** Two jobs, side by side: change the portfolio, or see it as clients do. */
function PortfolioSection() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ActionCard
        icon={PencilIcon}
        title="Edit your portfolio"
        text="Your headline, skills, links, the projects you show and whether you're available for work."
      >
        <Button asChild size="sm">
          <Link href="/developers/me/edit">Edit portfolio</Link>
        </Button>
      </ActionCard>
      <ActionCard
        icon={EyeIcon}
        title="See it as clients do"
        text="The page clients open when they find you in the developer directory."
      >
        <Button asChild size="sm" variant="outline">
          <Link href="/developers/me">View portfolio</Link>
        </Button>
      </ActionCard>
    </div>
  );
}

function ActionCard({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex h-full flex-col items-start gap-4">
        <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="space-y-1">
          <h2 className="text-base font-medium">{title}</h2>
          <p className="text-sm text-muted-foreground">{text}</p>
        </div>
        <div className="mt-auto">{children}</div>
      </CardContent>
    </Card>
  );
}
