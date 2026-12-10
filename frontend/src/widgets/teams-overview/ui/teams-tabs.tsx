"use client";

import type { ReactNode } from "react";

import { Badge } from "@/shared/ui/shadcn/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/shadcn/tabs";

import { TAB_LABEL, type TeamsTab } from "../model/split";

type Props = {
  initial: TeamsTab;
  panels: { tab: TeamsTab; waiting: number; content: ReactNode }[];
};

/** The Teams page's tabs. The chosen tab goes in the address (`?tab=`), so a refresh or a shared link keeps it. */
export function TeamsTabs({ initial, panels }: Props) {
  const remember = (value: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.replaceState(window.history.state, "", url);
  };
  return (
    <Tabs defaultValue={initial} onValueChange={remember} className="gap-6">
      <TabsList className="h-auto! w-fit max-w-full flex-wrap justify-start">
        {panels.map(({ tab, waiting }) => (
          <TabsTrigger key={tab} value={tab} className="h-auto! flex-none gap-2 px-3 py-1.5">
            {TAB_LABEL[tab]}
            {waiting > 0 ? (
              <Badge className="h-5 min-w-5 rounded-full px-1.5" aria-label={`${waiting} waiting on you`}>
                {waiting}
              </Badge>
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
      {panels.map(({ tab, content }) => (
        <TabsContent key={tab} value={tab}>
          {content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
