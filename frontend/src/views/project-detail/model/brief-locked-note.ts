import { STATUS_LABEL, type Project } from "@/entities/project";

/**
 * Why the owner can no longer edit their brief. A client brief locks when a
 * Team Lead is hired for it (#3). A project handed over to the client (NN-43)
 * came with its Lead, so it stays editable until the Lead sends the offer
 * (NN-45). Once that happens the reason is the offer, not the hire.
 */
export function briefLockedNote(project: Pick<Project, "kind" | "lead" | "status">): string {
  if (project.kind === "client" && project.lead && project.status === "Posted") {
    return "Your brief is locked now that you've hired a Team Lead.";
  }
  if (project.kind === "client" && project.status === "OfferSent") {
    return "Your brief is locked now that the Team Lead has sent you an offer.";
  }
  return `This project is ${STATUS_LABEL[project.status].toLowerCase()} and can no longer be edited.`;
}
