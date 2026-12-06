"use client";

import { HandIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { takeJob } from "@/entities/job";
import { useApiClient } from "@/shared/api/browser-client";
import { formatCalendarDate } from "@/shared/lib/format-date";
import { toast } from "@/shared/lib/toast";
import { ConfirmButton } from "@/shared/ui/molecules/confirm-button";

/** A developer takes an open job. One developer per job: the API refuses a second. */
export function TakeJobButton({ jobId, dueDate }: { jobId: number; dueDate: string }) {
  const api = useApiClient();
  const router = useRouter();
  return (
    <ConfirmButton
      label="Take this job"
      icon={<HandIcon aria-hidden />}
      title="Take this job?"
      description={`You'll be the only developer on it. It's due ${formatCalendarDate(dueDate)}: submit your code as a ZIP by then.`}
      confirmLabel="Take job"
      pendingLabel="Taking…"
      onConfirm={async () => {
        const result = await takeJob(api, jobId);
        if (!result.ok) return result.error.message;
        toast({ title: "The job is yours", description: "Submit your code here when it's done.", tone: "success" });
        router.refresh();
        return null;
      }}
    />
  );
}
