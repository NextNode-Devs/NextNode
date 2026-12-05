import { projectHref, type AttentionItem } from "@/entities/project";
import { formatMoney } from "@/shared/lib/format-money";

import type { OverviewProject } from "./overview";

/** What a client does next on one project; `action` is missing when it's someone else's turn. */
export type NextStep = { text: string; action?: { label: string; href: string } };

const CURRENCY = "CAD"; // every NextNode payment

/**
 * "What to do next" for a client, in the glossary's plain words (NN-49 #192;
 * docs/backlog-phase-3.md, B7). Something waiting on them comes first; then
 * where the project stands. `attention` may hold other projects' items.
 */
export function clientNextStep(item: OverviewProject, attention: readonly AttentionItem[]): NextStep {
  const { project, progress, needs_lead: needsLead } = item;
  const base = projectHref(project.id);
  const waiting = (kind: AttentionItem["kind"]) => attention.find((a) => a.project_id === project.id && a.kind === kind);
  const act = (text: string, { action_label: label, link: href }: AttentionItem): NextStep => ({ text, action: { label, href } });

  const review = waiting("review_milestone");
  if (review) return act("Check the finished milestone. Approve it, or ask for changes.", review);
  const offer = waiting("review_offer");
  if (offer) return act("Read the Team Lead's offer. Accept it, or decline it and say what to change.", offer);

  switch (project.status) {
    case "Posted": {
      const applicants = waiting("applicants_waiting");
      if (needsLead && applicants) return act("Choose a developer to lead your project.", applicants);
      if (needsLead) {
        return {
          text: "Find a developer to lead your project. You can invite one, or wait for developers to apply.",
          action: { label: "Find a developer", href: "/developers" },
        };
      }
      return { text: "Nothing to do right now. Your Team Lead is getting the team and your offer ready." };
    }
    case "OfferSent":
      return { text: "Nothing to do right now. Your Team Lead can send you a new offer." };
    case "Assigned":
      return progress && progress.paid_cents > 0
        ? { text: "Nothing to do right now. Your deposit is paid and the team is about to start." }
        : { text: "Pay the deposit so the team can start work.", action: { label: "Pay the deposit", href: base } };
    case "InProgress":
      return { text: "Nothing to do right now. The team is working, and we'll tell you when a milestone is ready for your check." };
    case "Completed":
      return {
        text: "Every milestone is approved. Give your final approval to finish the project.",
        action: { label: "Give final approval", href: `${base}/final-approval` },
      };
    case "Archived": {
      const payments = { label: "See payments", href: `${base}/payments` };
      if (!progress) return { text: "The project is finished. Check if anything is left to pay.", action: payments };
      const left = progress.total_cents - progress.paid_cents;
      return left > 0
        ? { text: `The project is finished. Pay the final payment of ${formatMoney(left, CURRENCY)}.`, action: payments }
        : { text: "Nothing left to do. The project is finished and paid." };
    }
    case "Closed":
      return { text: "Nothing left to do. This project was cancelled." };
  }
}
