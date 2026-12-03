import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import { StarProvider } from "../model/star-context";
import { StarButton, StarCountLine } from "./star-button";

const refresh = vi.fn();
const toast = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => null }));
vi.mock("@/shared/lib/toast", () => ({ toast: (...args: unknown[]) => toast(...args) }));

const ok = (star_count: number, starred_by_me: boolean): ApiResult<unknown> => ({
  ok: true,
  data: { project_id: 7, star_count, starred_by_me },
});

function fakeApi(result: ApiResult<unknown>) {
  return { post: vi.fn(async () => result), delete: vi.fn(async () => result) } as unknown as BrowserApi;
}

function renderStar(api: BrowserApi, star_count = 12, starred_by_me = false) {
  render(
    <StarProvider projectId={7} initial={{ star_count, starred_by_me }} api={api}>
      <StarCountLine />
      <StarButton />
    </StarProvider>,
  );
}

beforeEach(() => {
  refresh.mockClear();
  toast.mockClear();
});

describe("StarButton", () => {
  it("stars the project and says who starred it", async () => {
    const api = fakeApi(ok(13, true));
    renderStar(api);
    const button = screen.getByRole("button", { name: /^Star/ });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent("Starred by 12 clients");
    await userEvent.setup().click(button);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/projects/7/star/"));
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent("Starred");
    expect(screen.getByRole("status")).toHaveTextContent("Starred by you and 12 other clients");
    expect(button).toHaveAccessibleDescription("Starred by you and 12 other clients");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("removes the star", async () => {
    const api = fakeApi(ok(0, false));
    renderStar(api, 1, true);
    expect(screen.getByRole("status")).toHaveTextContent("Starred by you");
    await userEvent.setup().click(screen.getByRole("button", { name: /^Starred/ }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/api/projects/7/star/"));
    expect(screen.getByRole("status")).toHaveTextContent("No client stars yet");
  });

  it("puts the count back and says why when the server refuses", async () => {
    const api = fakeApi({ ok: false, error: { code: "FORBIDDEN", message: "Only clients can star projects." } });
    renderStar(api);
    const button = screen.getByRole("button", { name: /^Star/ });
    await userEvent.setup().click(button);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][0]).toMatchObject({ description: "Only clients can star projects.", tone: "error" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent("Starred by 12 clients");
    expect(refresh).not.toHaveBeenCalled();
  });
});
