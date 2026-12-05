import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MilestoneStatusBadge } from "./milestone-status-badge";

describe("MilestoneStatusBadge", () => {
  it("keeps the technical words unless a screen asks for the client's (NN-50)", () => {
    render(<MilestoneStatusBadge status="under_review" />);
    expect(screen.getByText("Under review")).toBeInTheDocument();
  });

  it("tells a client the milestone is waiting for their check", () => {
    render(<MilestoneStatusBadge status="under_review" forClient />);
    expect(screen.getByText("Waiting for your check")).toBeInTheDocument();
  });

  it("changes only that status for a client", () => {
    render(<MilestoneStatusBadge status="in_progress" forClient />);
    expect(screen.getByText("In progress")).toBeInTheDocument();
  });
});
