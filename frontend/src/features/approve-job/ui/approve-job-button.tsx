"use client";

import { CircleCheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { approveJob } from "@/entities/job";
import { useApiClient } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { ConfirmButton } from "@/shared/ui/molecules/confirm-button";

/** The client approves the developer's code. Paying for it is planned (A11). */
export function ApproveJobButton({ jobId, developerName }: { jobId: number; developerName: string }) {
  const api = useApiClient();
  const router = useRouter();
  return (
    <ConfirmButton
      label="Approve the work"
      icon={<CircleCheckIcon aria-hidden />}
      title="Approve this work?"
      description={`This tells ${developerName} the job is done. Download and check the code files first.`}
      confirmLabel="Approve"
      pendingLabel="Approving…"
      onConfirm={async () => {
        const result = await approveJob(api, jobId);
        if (!result.ok) return result.error.message;
        toast({ title: "Job approved", description: `${developerName} can see that you approved it.`, tone: "success" });
        router.refresh();
        return null;
      }}
    />
  );
}
