"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Shows its child at its own size, or shrinks the whole thing evenly when the
 * box is smaller (never enlarges). The guide's drawings keep their layout on a
 * small phone instead of squashing into each other.
 *
 * The scale is written straight to the element before the browser paints (a
 * layout effect, no React state), so a new drawing never shows at the wrong
 * size first; it changes again only when the box or drawing is resized.
 * Give it a `key` per drawing so each one is measured fresh.
 */
export function FitBox({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return;
    // offsetWidth/Height ignore the transform, so this measures the drawing's own size.
    const fit = () => {
      if (!content.offsetWidth || !content.offsetHeight) return;
      const scale = Math.min(1, box.clientWidth / content.offsetWidth, box.clientHeight / content.offsetHeight);
      content.style.transform = `scale(${scale})`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outer} className="flex size-full items-center justify-center overflow-hidden">
      <div ref={inner} className="shrink-0">
        {children}
      </div>
    </div>
  );
}
