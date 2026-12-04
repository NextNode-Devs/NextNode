import { OnboardingView } from "@/views/onboarding";

export const metadata = { title: "Set up your account" };

export default function Page({ searchParams }: PageProps<"/onboarding">) {
  // NN-48: the page a signed-out visitor opened, to return to afterwards.
  return <OnboardingView next={searchParams.then((s) => (typeof s.next === "string" ? s.next : null))} />;
}
