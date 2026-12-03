"use client";

import { useEffect, useState } from "react";

import {
  acceptHandover,
  declineHandover,
  getInterest,
  handOverProject,
  requestTeamLead,
  withdrawHandover,
  type InterestAction,
  type InterestRequest,
} from "@/entities/interest";
import { useApiClient, type ApiResult, type BrowserApi } from "@/shared/api/browser-client";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; request: InterestRequest };

/** The interest request behind a conversation, and the steps the viewer can take on it. */
export function useInterestDeal(interestId: number, injected?: BrowserApi) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState<InterestAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getInterest(api, interestId).then((result) => {
      if (cancelled) return;
      setState(result.ok ? { status: "ready", request: result.data } : { status: "error", message: result.error.message });
    });
    return () => {
      cancelled = true;
    };
  }, [api, interestId]);

  const act = async (action: InterestAction, priceCents?: number): Promise<boolean> => {
    if (state.status !== "ready") return false;
    const { request } = state;
    const handoverId = request.handover?.id ?? 0;
    const calls: Partial<Record<InterestAction, () => Promise<ApiResult<InterestRequest>>>> = {
      request_lead: () => requestTeamLead(api, request.id),
      hand_over: () => handOverProject(api, request.project_id, request.id, priceCents ?? 0),
      accept_handover: () => acceptHandover(api, handoverId),
      decline_handover: () => declineHandover(api, handoverId),
      withdraw_handover: () => withdrawHandover(api, handoverId),
    };
    const call = calls[action];
    if (!call) return false;
    setBusy(action);
    setError(null);
    const result = await call();
    setBusy(null);
    if (!result.ok) {
      setError(result.error.fields?.price_cents?.[0] ?? result.error.message);
      return false;
    }
    setState({ status: "ready", request: result.data });
    return true;
  };

  return { state, busy, error, act };
}
