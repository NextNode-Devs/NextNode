import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { InterestRequest } from "@/entities/interest";

import { InterestDeal } from "./interest-deal";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

type HookState = { status: "loading" } | { status: "ready"; request: InterestRequest };
const hook = vi.hoisted(() => ({
  state: { status: "loading" } as HookState,
  busy: null as string | null,
  error: null as string | null,
  act: vi.fn(async (...args: unknown[]) => args.length >= 0),
}));
vi.mock("../model/use-interest-deal", () => ({ useInterestDeal: () => hook }));

const base: InterestRequest = {
  id: 5,
  project_id: 7,
  project_title: "Habit tracker",
  client: { account_id: 9, name: "Grace" },
  developer: { account_id: 2, name: "Linus" },
  lead: { account_id: 1, name: "Ada" },
  message: "Can I buy this?",
  status: "accepted",
  lead_in_conversation: false,
  conversation_id: "c1",
  created_at: null,
  handover: null,
  actions: [],
};

const show = (overrides: Partial<InterestRequest>, me: number) => {
  hook.state = { status: "ready", request: { ...base, ...overrides } };
  return render(<InterestDeal interestId={5} myAccountId={me} />);
};

beforeEach(() => {
  hook.act.mockClear();
  push.mockClear();
});

describe("InterestDeal", () => {
  it("lets a developer who isn't the Lead bring the Lead in", () => {
    show({ actions: ["request_lead"] }, 2);
    fireEvent.click(screen.getByRole("button", { name: "Bring in the Team Lead (Ada)" }));
    expect(hook.act).toHaveBeenCalledWith("request_lead");
    expect(screen.queryByRole("button", { name: /Hand over/ })).toBeNull();
  });

  it("checks the Lead's price before offering the handover", async () => {
    show({ lead_in_conversation: true, actions: ["hand_over"] }, 1);
    fireEvent.click(screen.getByRole("button", { name: "Hand over to client" }));
    const price = await screen.findByLabelText("Agreed price (CAD)");
    fireEvent.change(price, { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Offer the handover" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("at least");
    fireEvent.change(price, { target: { value: "2,500" } });
    fireEvent.click(screen.getByRole("button", { name: "Offer the handover" }));
    await waitFor(() => expect(hook.act).toHaveBeenCalledWith("hand_over", 250_000));
  });

  it("lets only the client accept, then goes to the project", async () => {
    const handover = { id: 3, status: "offered" as const, price_cents: 250_000, offered_at: null, decided_at: null };
    show({ lead_in_conversation: true, handover, actions: ["accept_handover", "decline_handover"] }, 9);
    expect(screen.getByText(/Price agreed/)).toHaveTextContent("2,500");
    fireEvent.click(screen.getByRole("button", { name: "Accept the project" }));
    const buttons = await screen.findAllByRole("button", { name: "Accept the project" });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/projects/7"));
  });
});
