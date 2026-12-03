"use client";

import { XIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/shadcn/button";

import { GUIDE_STEPS } from "../model/steps";
import { GuideNote, GuideTerm, GuideTitle } from "./guide-bits";
import { GuideIllustration } from "./guide-illustrations";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opens it, so focus returns there on close. */
  trigger?: ReactNode;
};

const LAST = GUIDE_STEPS.length - 1;

/**
 * "How NextNode works" as a slideshow (NN-50): a welcome, the four steps and
 * the optional path, with dots showing where you are. The card keeps one size
 * on every step (long text scrolls inside it). Radix traps focus; Esc, the X
 * and "Skip guide" close it; the arrow keys move between steps.
 */
export function GuideDialog({ open, onOpenChange, trigger }: Props) {
  const [index, setIndex] = useState(0);
  const reduceMotion = useReducedMotion();
  const step = GUIDE_STEPS[index];
  const hidden = reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 };

  const change = (next: boolean) => {
    if (!next) setIndex(0); // the next opening starts from the welcome
    onOpenChange(next);
  };
  const go = (to: number) => setIndex(Math.max(0, Math.min(LAST, to)));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") go(index + 1);
    if (event.key === "ArrowLeft") go(index - 1);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={change}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <AnimatePresence>
        {open ? (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-overlay backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            </DialogPrimitive.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6">
              <DialogPrimitive.Content asChild forceMount aria-describedby={undefined} onKeyDown={onKeyDown}>
                <motion.div
                  className="pointer-events-auto flex h-[min(680px,calc(100dvh-1rem))] w-full max-w-[720px] flex-col overflow-hidden rounded-2xl bg-background shadow-2xl focus:outline-none"
                  initial={hidden}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={hidden}
                  transition={{ type: "spring", stiffness: 320, damping: 28 }}
                >
                  <div className="flex items-center justify-between gap-3 pt-2 pr-3 pl-5 sm:pt-3.5 sm:pr-4 sm:pl-6">
                    <p className="text-[13px] text-muted-foreground">How NextNode works · {step.counter}</p>
                    <DialogPrimitive.Close asChild>
                      <Button type="button" variant="ghost" size="icon" aria-label="Close the guide">
                        <XIcon aria-hidden />
                      </Button>
                    </DialogPrimitive.Close>
                  </div>

                  {/* Shorter on short screens, so the text keeps room; the drawing shrinks to fit. */}
                  <div className="mx-4 mt-1 h-[clamp(130px,28dvh,250px)] shrink-0 rounded-xl bg-muted p-3 sm:mx-5 sm:mt-2 sm:p-5">
                    <GuideIllustration step={step.id} />
                  </div>

                  {/* Read out when the step changes, since focus stays on Next. */}
                  <div aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-[22px] pt-4 pb-2 sm:px-6 sm:pt-5">
                    <DialogPrimitive.Title asChild>
                      <div>
                        <GuideTitle step={step} />
                      </div>
                    </DialogPrimitive.Title>
                    <p className="text-[15px] leading-relaxed text-foreground/85">{step.body}</p>
                    {step.id === "welcome" ? (
                      <Link
                        href="/guide"
                        onClick={() => change(false)}
                        className="w-fit text-sm font-medium underline underline-offset-4 hover:text-muted-foreground"
                      >
                        Prefer to read? See the full guide
                      </Link>
                    ) : null}
                    {step.note ? <GuideNote note={step.note} /> : null}
                    {/* The payments card is full with its note; /guide shows its term. */}
                    {step.term && !step.note ? <GuideTerm term={step.term} /> : null}
                  </div>

                  {/* Phones put the dots on their own row so Back and Next keep full-size buttons. */}
                  <div className="grid grid-cols-2 items-center gap-x-2 gap-y-1 border-t px-4 py-3 sm:grid-cols-[1fr_auto_1fr]">
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 justify-self-start text-muted-foreground"
                      onClick={() => (index === 0 ? change(false) : go(index - 1))}
                    >
                      {index === 0 ? "Skip guide" : "Back"}
                    </Button>
                    <Dots index={index} onPick={go} />
                    <Button
                      type="button"
                      className="min-h-11 min-w-24 justify-self-end"
                      onClick={() => (index === LAST ? change(false) : go(index + 1))}
                    >
                      {index === 0 ? "Show me" : index === LAST ? "Done" : "Next"}
                    </Button>
                  </div>
                </motion.div>
              </DialogPrimitive.Content>
            </div>
          </DialogPrimitive.Portal>
        ) : null}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}

/** One dot per step; the current one is a bar, the optional path's is hollow. */
function Dots({ index, onPick }: { index: number; onPick: (to: number) => void }) {
  return (
    <div role="group" aria-label="Guide steps" className="flex justify-center gap-0.5 max-sm:col-span-2 max-sm:row-start-1">
      {GUIDE_STEPS.map((s, i) => (
        <button
          key={s.id}
          type="button"
          aria-label={`${s.counter}: ${s.title}`}
          aria-current={i === index ? "step" : undefined}
          onClick={() => onPick(i)}
          className="flex size-6 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span
            className={cn(
              "block h-2 rounded-full transition-[width] motion-reduce:transition-none",
              i === index ? "w-5 bg-foreground" : "w-2",
              i !== index && (s.optional ? "border-[1.5px] border-muted-foreground" : "bg-muted-foreground/40"),
            )}
          />
        </button>
      ))}
    </div>
  );
}
