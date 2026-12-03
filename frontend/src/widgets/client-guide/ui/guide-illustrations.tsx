import { ArrowDownIcon, ArrowRightIcon, CheckIcon, CrownIcon, FileTextIcon, UsersIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

import type { GuideStepId } from "../model/steps";
import { FitBox } from "./fit-box";

/**
 * Small, static drawings of the real screens (NN-50): not screenshots, so they
 * stay in step with the UI and readable on a phone. The one thing to look for
 * is highlighted. Each is drawn at a fixed size and shrinks as a whole on
 * small screens (FitBox), so its parts never squash into each other.
 * Decorative: the step's text says everything, so they are hidden from
 * screen readers.
 */
export function GuideIllustration({ step }: { step: GuideStepId }) {
  const drawing = {
    // Phones stack the four steps; wider screens put them in a row (CSS only, no JS width checks).
    welcome: (
      <>
        <div className="sm:hidden">
          <WelcomeStacked />
        </div>
        <div className="max-sm:hidden">
          <WelcomeRow />
        </div>
      </>
    ),
    brief: <Brief />,
    lead: <Lead />,
    plan: <Plan />,
    payments: <Payments />,
    adopt: <Adopt />,
  }[step];
  return (
    <div aria-hidden className="size-full text-xs text-foreground">
      <FitBox key={step}>{drawing}</FitBox>
    </div>
  );
}

/** Each label in two lines, broken where it reads best under its icon. */
const WELCOME = [
  { icon: FileTextIcon, lines: ["Post your", "project"] },
  { icon: CrownIcon, lines: ["Hire a", "Team Lead"] },
  { icon: UsersIcon, lines: ["Your team", "builds it"] },
  { icon: CheckIcon, lines: ["You approve", "and pay"] },
].map((s) => ({ ...s, label: s.lines.join(" ") }));

function Tile({ icon: Icon, last, small }: { icon: typeof CheckIcon; last: boolean; small?: boolean }) {
  return (
    <span
      className={cn(
        "flex items-center justify-center justify-self-center rounded-xl border",
        small ? "size-10" : "size-12",
        last ? "border-highlight bg-highlight text-highlight-foreground" : "bg-background",
      )}
    >
      <Icon className={small ? "size-5" : "size-[22px]"} />
    </span>
  );
}

/** Icons and arrows on one line; the labels underneath, each under its icon. */
function WelcomeRow() {
  return (
    <div className="grid grid-cols-[6.5rem_1.75rem_6.5rem_1.75rem_6.5rem_1.75rem_6.5rem] items-center gap-y-2.5">
      {WELCOME.flatMap((s, i) => [
        <Tile key={s.label} icon={s.icon} last={i === WELCOME.length - 1} />,
        i < WELCOME.length - 1 ? <ArrowRightIcon key={`a${i}`} className="size-[18px] justify-self-center text-muted-foreground" /> : null,
      ])}
      {WELCOME.flatMap((s, i) => [
        <span key={s.label} className="self-start text-center text-[13px] leading-snug font-medium">
          {s.lines[0]} <br />
          {s.lines[1]}
        </span>,
        i < WELCOME.length - 1 ? <span key={`g${i}`} /> : null,
      ])}
    </div>
  );
}

/** Phones: the four steps stacked, with arrows pointing down. */
function WelcomeStacked() {
  return (
    <div className="grid grid-cols-[2.5rem_auto] items-center gap-x-3.5 gap-y-0.5">
      {WELCOME.flatMap((s, i) => [
        <Tile key={s.label} icon={s.icon} last={i === WELCOME.length - 1} small />,
        <span key={`l${i}`} className="text-sm font-medium">
          {s.label}
        </span>,
        ...(i < WELCOME.length - 1
          ? [<ArrowDownIcon key={`a${i}`} className="size-3.5 justify-self-center text-muted-foreground" />, <span key={`g${i}`} />]
          : []),
      ])}
    </div>
  );
}

const box = "rounded-xl border bg-background p-3.5";
const chip = "rounded-md border px-2.5 py-1";
const highlighted = "rounded-md bg-highlight px-2.5 py-1 font-medium text-highlight-foreground ring-4 ring-highlight/25";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-muted-foreground">{label}</div>
      <div className="truncate rounded-md border px-2 py-1.5">{children}</div>
    </div>
  );
}

function Brief() {
  return (
    <div className={cn(box, "flex w-[300px] flex-col gap-2.5")}>
      <Field label="Title">Booking app for my studio</Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Budget">CAD 4,000</Field>
        <Field label="Needed by">Mar 1, 2027</Field>
      </div>
      <span className={cn(highlighted, "self-end")}>Publish brief</span>
    </div>
  );
}

function Person({ name, detail, hire, faded }: { name: string; detail: string; hire?: boolean; faded?: boolean }) {
  return (
    <div className={cn(box, "flex items-center gap-2.5 p-3", faded && "opacity-60")}>
      <span className="size-8 shrink-0 rounded-full bg-muted" />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">{name}</div>
        <div className="truncate text-muted-foreground">{detail}</div>
      </div>
      <span className={cn(chip, "shrink-0")}>Chat</span>
      {hire ? <span className={cn(highlighted, "shrink-0")}>Hire as Team Lead</span> : null}
    </div>
  );
}

function Lead() {
  return (
    <div className="flex w-[330px] flex-col gap-2 sm:w-[380px]">
      <Person name="Ada" detail="4 projects shipped · React, Django" hire />
      <Person name="Linus" detail="2 projects shipped · Next.js" faded />
    </div>
  );
}

function Plan() {
  const milestones = [
    ["Designs and booking page", "Jan 15"],
    ["Accounts and reminders", "Feb 5"],
    ["Launch", "Mar 1"],
  ];
  return (
    <div className={cn(box, "flex w-[340px] flex-col gap-2.5")}>
      <div className="flex justify-between text-[13px] font-semibold">
        <span>Offer from Ada</span>
        <span>CAD 10,000</span>
      </div>
      <ol className="flex flex-col gap-1.5">
        {milestones.map(([name, date], i) => (
          <li key={name} className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex size-[18px] shrink-0 items-center justify-center rounded-full text-[11px]",
                i === 0 ? "bg-foreground text-background" : "border border-muted-foreground/60",
              )}
            >
              {i + 1}
            </span>
            <span className="min-w-0 truncate">{name}</span>
            <span className="ml-auto text-muted-foreground">{date}</span>
          </li>
        ))}
      </ol>
      <div className="flex justify-end gap-2">
        <span className={chip}>Ask for changes</span>
        <span className={highlighted}>Accept offer</span>
      </div>
    </div>
  );
}

/** The deposit, three milestones at no charge, and the final payment. */
function Payments() {
  const points = [
    { label: "Deposit", sub: "20% to start", pay: true },
    { label: "Milestone 1", sub: "no charge" },
    { label: "Milestone 2", sub: "no charge" },
    { label: "Milestone 3", sub: "no charge" },
    { label: "Final payment", sub: "when you approve", pay: true },
  ];
  return (
    <div className="relative grid w-[350px] grid-cols-5 gap-0.5 sm:w-[420px] sm:gap-1">
      <span className="absolute inset-x-[10%] top-[13px] h-0.5 bg-border" />
      {points.map((p) => (
        <div key={p.label} className="relative flex flex-col items-center gap-1.5 text-center">
          {p.pay ? (
            <span className="flex size-7 items-center justify-center rounded-full bg-highlight text-[13px] font-bold text-highlight-foreground ring-4 ring-highlight/20">
              $
            </span>
          ) : (
            <span className="my-[7px] size-3.5 rounded-full border-2 border-muted-foreground/60 bg-background" />
          )}
          <span className={cn("leading-tight", p.pay ? "font-semibold" : "font-medium whitespace-nowrap")}>{p.label}</span>
          <span className="text-[11px] leading-tight text-muted-foreground">{p.sub}</span>
        </div>
      ))}
    </div>
  );
}

function Adopt() {
  return (
    <div className={cn(box, "flex w-[320px] flex-col gap-2.5")}>
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-secondary px-2 py-0.5 font-medium">Developer project</span>
        <span className="text-muted-foreground">12 client stars</span>
      </div>
      <div className="text-[13px] font-semibold">Open-source deploy CLI</div>
      <div className="flex justify-end gap-2">
        <span className={highlighted}>Interested</span>
        <span className={chip}>Star</span>
      </div>
    </div>
  );
}
