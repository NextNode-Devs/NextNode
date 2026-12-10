"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/shared/ui/shadcn/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/shared/ui/shadcn/sheet";

import type { NavViewer } from "../model/nav";
import { AppNav } from "./app-nav";

/** Below `md` the sidebar is hidden; this button opens the same navigation from the left. */
export function MobileNav({ viewer }: { viewer: NavViewer | null }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
          <MenuIcon aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 gap-0 p-0">
        <SheetHeader className="border-b">
          <SheetTitle>
            <Link href="/" onClick={() => setOpen(false)}>
              NextNode
            </Link>
          </SheetTitle>
          <SheetDescription className="sr-only">Where you can go in NextNode</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col overflow-y-auto p-3">
          <AppNav viewer={viewer} onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
