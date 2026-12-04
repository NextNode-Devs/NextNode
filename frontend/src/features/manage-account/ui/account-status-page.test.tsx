import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AccountStatusPage } from "./account-status-page";

describe("AccountStatusPage", () => {
  it("offers Deactivate (pumpkin) above Delete (red)", async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    render(<AccountStatusPage onChoose={onChoose} />);

    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Deactivate account", "Delete account"]);
    const deactivate = screen.getByRole("button", { name: "Deactivate" });
    const remove = screen.getByRole("button", { name: "Delete account" });
    expect(deactivate.className).toMatch(/bg-pumpkin/);
    expect(remove.className).toMatch(/bg-danger/);

    await user.click(deactivate);
    await user.click(remove);
    expect(onChoose.mock.calls).toEqual([["deactivate"], ["delete"]]);
  });
});
