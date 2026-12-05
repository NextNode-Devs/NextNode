import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CopyLinkButton } from "./copy-link-button";

const toast = vi.fn();
vi.mock("@/shared/lib/toast", () => ({ toast: (input: unknown) => toast(input) }));

const URL = "https://nextnode.example/share/abc";
const setClipboard = (clipboard: unknown) => Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });

describe("CopyLinkButton", () => {
  beforeEach(() => toast.mockClear());

  const show = () => {
    const onResult = vi.fn();
    render(<CopyLinkButton url={URL} label="Copy portfolio link" copiedTitle="Portfolio link copied" onResult={onResult} />);
    return onResult;
  };

  it("copies the link with the keyboard and confirms it", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    setClipboard({ writeText });
    const onResult = show();
    await user.tab();
    expect(screen.getByRole("button", { name: "Copy portfolio link" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(toast).toHaveBeenCalledWith({ title: "Portfolio link copied", description: undefined, tone: "success" });
    expect(onResult).toHaveBeenCalledWith(true);
  });

  it("says so when the browser has no clipboard", async () => {
    const user = userEvent.setup();
    setClipboard(undefined);
    const onResult = show();
    await user.click(screen.getByRole("button"));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't copy the link", tone: "error" }));
    expect(onResult).toHaveBeenCalledWith(false);
  });
});
