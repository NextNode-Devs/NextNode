"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * The page scrolls inside its own area under the top bar, not the window, so
 * Next's own scroll-to-top on navigation doesn't reach it: start each new
 * page at the top here (unless the address names a spot, `#notifications`).
 */
export function ScrollReset({ targetId }: { targetId: string }) {
  const pathname = usePathname();
  useEffect(() => {
    if (window.location.hash) return;
    document.getElementById(targetId)?.scrollTo({ top: 0 });
  }, [pathname, targetId]);
  return null;
}
