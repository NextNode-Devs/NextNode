import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DashboardPage } from "./dashboard-page";

describe("DashboardPage", () => {
  it("is a region named by its one h1", () => {
    render(
      <DashboardPage title="Invitations" description="Invitations to lead a project or join a team.">
        <p>Yoga studio bookings</p>
      </DashboardPage>,
    );
    const region = screen.getByRole("region", { name: "Invitations" });
    expect(region).toHaveTextContent("Yoga studio bookings");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
