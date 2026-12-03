import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GUIDE_STEPS } from "../model/steps";
import { GuideDialog } from "./guide-dialog";

function renderGuide(onOpenChange = vi.fn()) {
  render(<GuideDialog open onOpenChange={onOpenChange} />);
  return { onOpenChange, user: userEvent.setup() };
}

describe("GuideDialog", () => {
  it("walks from the welcome through the four steps to the optional path", async () => {
    const { user, onOpenChange } = renderGuide();
    const dialog = screen.getByRole("dialog", { name: "Welcome to NextNode" });
    expect(dialog).toHaveTextContent("How NextNode works · Welcome");
    expect(screen.getByRole("link", { name: "Prefer to read? See the full guide" })).toHaveAttribute("href", "/guide");

    await user.click(screen.getByRole("button", { name: "Show me" }));
    expect(screen.getByRole("dialog", { name: "Describe your project" })).toHaveTextContent("Step 1 of 4");
    expect(screen.getByText("Terminology")).toBeInTheDocument();

    for (const title of ["Pick a Team Lead", "Agree on the plan", "Pay in two steps"]) {
      await user.click(screen.getByRole("button", { name: "Next" }));
      expect(screen.getByRole("dialog", { name: title })).toBeInTheDocument();
    }
    await user.click(screen.getByRole("button", { name: "Next" }));
    const last = screen.getByRole("dialog", { name: /Another path: take on a developer's idea/ });
    expect(last).toHaveTextContent("Also on NextNode");
    expect(last).toHaveTextContent("Prototype");

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("labels the deposit holding Planned and never claims it works", async () => {
    const { user } = renderGuide();
    await user.click(screen.getByRole("button", { name: /Step 4 of 4/ }));
    const dialog = screen.getByRole("dialog", { name: "Pay in two steps" });
    expect(dialog).toHaveTextContent("Planned");
    expect(dialog).toHaveTextContent("NextNode will hold your deposit");
    expect(dialog).not.toHaveTextContent("Terminology"); // the card is full; /guide shows the term
  });

  it("moves with the dots and the arrow keys, and Back returns", async () => {
    const { user } = renderGuide();
    const dots = screen.getAllByRole("button", { name: /^(Welcome|Step \d of 4|Also on NextNode):/ });
    expect(dots).toHaveLength(GUIDE_STEPS.length);
    expect(dots[0]).toHaveAttribute("aria-current", "step");
    await user.click(dots[2]);
    expect(screen.getByRole("dialog", { name: "Pick a Team Lead" })).toBeInTheDocument();
    expect(dots[2]).toHaveAttribute("aria-current", "step");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("dialog", { name: "Agree on the plan" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("dialog", { name: "Pick a Team Lead" })).toBeInTheDocument();
  });

  it("closes from the welcome with Skip guide or the X", async () => {
    const { user, onOpenChange } = renderGuide();
    await user.click(screen.getByRole("button", { name: "Skip guide" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await user.click(screen.getByRole("button", { name: "Close the guide" }));
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });
});
