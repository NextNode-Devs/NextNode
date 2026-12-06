import type { Metadata } from "next";

import { SharedPortfolioView } from "@/views/shared-portfolio";

export const metadata: Metadata = {
  title: "Shared portfolio",
  // Meant for the people the link was sent to: keep it out of search engines,
  // and don't pass the link on in the Referer header.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Page({ params }: PageProps<"/share/portfolios/[token]">) {
  // Resolved inside the view's Suspense boundary, so the page shell renders at once.
  return <SharedPortfolioView token={params.then((p) => p.token)} />;
}
