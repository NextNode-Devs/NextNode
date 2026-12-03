/**
 * "How NextNode works" (NN-50, #193): the first-time guide for clients, from
 * Stakeholder Meeting 2 (clients found the terms overwhelming). The slideshow
 * on the dashboard and the `/guide` page read the same steps.
 *
 * Payments follow the Phase 2/3 rules: a 20 % deposit by default (20-40 % on
 * the offer), the final payment on approval, nothing per milestone; the
 * deposit holding is only ever shown labelled "Planned".
 */

export type GuideStepId = "welcome" | "brief" | "lead" | "plan" | "payments" | "adopt";

export type GuideStep = {
  id: GuideStepId;
  /** The small line above the card: "Welcome", "Step 1 of 4", "Also on NextNode". */
  counter: string;
  title: string;
  body: string;
  /** One word explained, in the "Terminology" box. */
  term?: { word: string; meaning: string };
  /** A disclaimer box for what the running product doesn't do yet. */
  note?: { badge: "Planned" | "Prototype"; heading?: string; text: string };
  /** Shown as a badge beside the title (the step itself is a prototype). */
  badge?: "Prototype";
  /** The optional path after the four core steps. */
  optional?: boolean;
};

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: "welcome",
    counter: "Welcome",
    title: "Welcome to NextNode",
    body: "With NextNode, you can have your project built by a dedicated team of developers. This guide walks you through how a project works, from your first post to the finished product. You can open it again from your dashboard any time.",
  },
  {
    id: "brief",
    counter: "Step 1 of 4",
    title: "Describe your project",
    body: "Post your project brief, describing what you want to build, your budget, when you'd like it done, and any useful documents. Developers read your brief before they apply to lead your project.",
    term: {
      word: "Brief",
      meaning:
        "the description and details of your project. Everyone on NextNode can read it. It locks once you hire a Team Lead, so everyone works from the same plan.",
    },
  },
  {
    id: "lead",
    counter: "Step 2 of 4",
    title: "Pick a Team Lead",
    body: "Developers apply to lead your project. Look at their past work, chat with them, then hire the one you trust. Your Team Lead will hire the rest of your team.",
    term: {
      word: "Team Lead",
      meaning: "the developer who manages your project and leads a team of 5 to 7 people, themselves included.",
    },
  },
  {
    id: "plan",
    counter: "Step 3 of 4",
    title: "Agree on the plan",
    body: "Your Team Lead looks at what your project needs and sends an offer with the price, dates and milestones. Ask for changes, or accept the offer to start development. As each milestone is delivered, you review the progress and approve the next step.",
    term: {
      word: "Milestone",
      meaning: "one key step of the project, planned by your team for you to check before the next step starts.",
    },
  },
  {
    id: "payments",
    counter: "Step 4 of 4",
    title: "Pay in two steps",
    body: "A 20% deposit lets your team start development. You and your Team Lead can agree on a bigger deposit in the offer, up to 40%. You pay the rest when you approve the finished project, and nothing is charged in between. Payments go through Stripe, and you get a receipt for each one.",
    note: {
      badge: "Planned",
      heading: "Coming later",
      text: "NextNode will hold your deposit until you approve milestone 1 or 2, then pay it to your team. Until then, you'll be able to cancel and get it back, minus Stripe's processing fee.",
    },
    term: {
      word: "Deposit",
      meaning: "the first payment, which starts the work and shows you're committed.",
    },
  },
  {
    id: "adopt",
    counter: "Also on NextNode",
    title: "Another path: take on a developer's idea",
    body: "Developers also post projects of their own. Star the ones you like, or press Interested to message the team. You can then take the project on as its client: you agree on an offer and pay for it like your own project, and its Team Lead keeps managing it.",
    badge: "Prototype",
    optional: true,
    term: {
      word: "Developer project",
      meaning: "an idea a team of developers started themselves, which a client can take on.",
    },
  },
];

/** The four core steps, numbered on `/guide`; the optional one follows with a "+". */
export const CORE_STEPS = GUIDE_STEPS.filter((s) => s.id !== "welcome" && !s.optional);
export const OPTIONAL_STEPS = GUIDE_STEPS.filter((s) => s.optional);
