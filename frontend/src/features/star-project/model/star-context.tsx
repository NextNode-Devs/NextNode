"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";

import { setProjectStar, type StarState } from "@/entities/project";
import { useApiClient, type BrowserApi } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";

type StarContextValue = StarState & { sending: boolean; toggle: () => Promise<void> };

const StarContext = createContext<StarContextValue | null>(null);

type Props = {
  projectId: number;
  initial: StarState;
  children: ReactNode;
  /** For tests; the page uses the signed-in browser client. */
  api?: BrowserApi;
};

/** Shares one star between the count line on the badge row and the Star button below it. */
export function StarProvider({ projectId, initial, children, api: injected }: Props) {
  const browserApi = useApiClient();
  const api = injected ?? browserApi;
  const router = useRouter();
  const [state, setState] = useState<StarState>(initial);
  const [sending, setSending] = useState(false);

  const toggle = async () => {
    if (sending) return;
    const before = state;
    const next = !before.starred_by_me;
    // Shown at once; put back if the server refuses.
    setState({ starred_by_me: next, star_count: Math.max(0, before.star_count + (next ? 1 : -1)) });
    setSending(true);
    const result = await setProjectStar(api, projectId, next);
    setSending(false);
    if (!result.ok) {
      setState(before);
      toast({
        title: next ? "Couldn't star this project" : "Couldn't remove your star",
        description: result.error.message,
        tone: "error",
      });
      return;
    }
    setState({ star_count: result.data.star_count, starred_by_me: result.data.starred_by_me });
    router.refresh(); // search and dashboard cards read the new count
  };

  return <StarContext.Provider value={{ ...state, sending, toggle }}>{children}</StarContext.Provider>;
}

export function useStar(): StarContextValue {
  const value = useContext(StarContext);
  if (!value) throw new Error("useStar needs a StarProvider");
  return value;
}
