import { CircleHelpIcon } from "lucide-react";
import Link from "next/link";

import { getViewer } from "@/entities/viewer";

/** In the Support dialog, for clients: "How NextNode works" (NN-50). Nothing for anyone else. */
export async function GuideLink() {
  const viewer = await getViewer();
  if (!viewer.ok || viewer.data.account?.role !== "client") return null;
  return (
    <Link
      href="/guide"
      className="inline-flex w-fit items-center gap-1.5 font-medium underline underline-offset-4 hover:text-muted-foreground"
    >
      <CircleHelpIcon className="size-4" aria-hidden />
      How NextNode works
    </Link>
  );
}
