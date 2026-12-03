import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_NOTIFICATION_SETTINGS, type NotificationSettings } from "@/entities/notification";

import { NotificationSettingsForm } from "./notification-settings-form";

const underConstruction = vi.fn();
vi.mock("@/shared/lib/toast", () => ({ underConstruction: (feature: string) => underConstruction(feature) }));
const api = { put: vi.fn() };
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => api }));

const setPermission = (permission: NotificationPermission | undefined) =>
  vi.stubGlobal("Notification", permission === undefined ? undefined : { permission });

const STORED: NotificationSettings = { ...DEFAULT_NOTIFICATION_SETTINGS, hiring: { in_app: false, email: true } };
const show = (audience: "client" | "developer" = "developer") =>
  render(<NotificationSettingsForm initial={STORED} audience={audience} />);
const save = () => screen.getByRole("button", { name: "Save settings" });

describe("NotificationSettingsForm", () => {
  beforeEach(() => {
    setPermission("default");
    api.put.mockReset();
    underConstruction.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("starts from the stored settings, and says emails aren't sent", () => {
    show();
    expect(screen.getAllByRole("switch")).toHaveLength(10);
    expect(screen.getByRole("switch", { name: "Hiring: In the app" })).not.toBeChecked();
    const email = screen.getByRole("switch", { name: "Messages: Email" });
    expect(email).not.toBeChecked();
    expect(email).toHaveAccessibleDescription(/NextNode doesn't send emails yet/);
  });

  it("saves every category with the keyboard and confirms it", async () => {
    const user = userEvent.setup();
    api.put.mockImplementation(async (_path: string, body: NotificationSettings) => ({ ok: true, data: body }));
    show();
    screen.getByRole("switch", { name: "Messages: Email" }).focus();
    await user.keyboard(" ");
    expect(screen.getByRole("status")).toHaveTextContent("You have changes to save.");
    save().focus();
    await user.keyboard("{Enter}");
    expect(api.put).toHaveBeenCalledWith("/api/notifications/settings/", {
      ...STORED,
      messages: { in_app: true, email: true },
    });
    expect(await screen.findByText("Settings saved.")).toBeInTheDocument();
    expect(save()).toHaveFocus();
  });

  it("resets to the defaults, which still need saving", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(screen.getByRole("switch", { name: "Hiring: In the app" })).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("You have changes to save.");
    expect(api.put).not.toHaveBeenCalled();
  });

  it("keeps the choices and says what's wrong when saving fails", async () => {
    const user = userEvent.setup();
    api.put.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Some notification settings need attention.", fields: { team: ["Choose on or off."] } },
    });
    show();
    const team = screen.getByRole("switch", { name: "Team: In the app" });
    await user.click(team);
    await user.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("Your settings weren't saved. Some notification settings need attention.");
    expect(team).not.toBeChecked();
    expect(team).toHaveAccessibleDescription("Choose on or off.");
  });

  it("asks a signed-out person to sign in again", async () => {
    const user = userEvent.setup();
    api.put.mockResolvedValue({ ok: false, error: { code: "UNAUTHENTICATED", message: "x" } });
    show();
    await user.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("Your session has ended. Sign in again");
  });

  it("uses plain words for clients", () => {
    const { unmount } = show("client");
    expect(screen.getByText(/work waiting for your check/)).toBeInTheDocument();
    expect(screen.queryByText(/repository/i)).not.toBeInTheDocument();
    unmount();
    show("developer");
    expect(screen.getByText(/repository/i)).toBeInTheDocument();
  });

  it("marks browser alerts as planned, and reports what the browser allows", async () => {
    const user = userEvent.setup();
    const { unmount } = show();
    expect(screen.getByText("Planned")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Turn on browser alerts" }));
    expect(underConstruction).toHaveBeenCalledWith("Turn on browser alerts");
    expect(api.put).not.toHaveBeenCalled();
    unmount();
    setPermission("denied");
    const denied = show();
    expect(screen.getByText("This browser has blocked notifications from NextNode.")).toBeInTheDocument();
    denied.unmount();
    setPermission("granted");
    const granted = show();
    expect(screen.getByText("This browser allows alerts from NextNode.")).toBeInTheDocument();
    granted.unmount();
    setPermission(undefined);
    show();
    expect(screen.getByText(/This browser can't show alerts/)).toBeInTheDocument();
  });
});
