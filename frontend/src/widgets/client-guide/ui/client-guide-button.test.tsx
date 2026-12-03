import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { ClientGuideButton } from "./client-guide-button";

const KEY = "nextnode:client-guide-seen:7";

beforeEach(() => window.localStorage.clear());

describe("ClientGuideButton", () => {
  it("opens by itself once for a first-time client, and remembers it was closed", async () => {
    const { unmount } = render(<ClientGuideButton accountId={7} autoOpen />);
    expect(await screen.findByRole("dialog", { name: "Welcome to NextNode" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Skip guide" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull()); // after the exit animation
    expect(window.localStorage.getItem(KEY)).toBe("1");
    unmount();

    render(<ClientGuideButton accountId={7} autoOpen />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays closed for a client who already has projects, until they ask", async () => {
    render(<ClientGuideButton accountId={7} autoOpen={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: /How NextNode works/ }));
    expect(screen.getByRole("dialog", { name: "Welcome to NextNode" })).toBeInTheDocument();
  });
});
