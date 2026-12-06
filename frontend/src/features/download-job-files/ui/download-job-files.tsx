"use client";

import { DownloadIcon, Loader2Icon } from "lucide-react";
import { useState } from "react";

import { downloadJobFiles } from "@/entities/job";
import { useApiClient } from "@/shared/api/browser-client";
import { Button } from "@/shared/ui/shadcn/button";

/**
 * Downloads the job's ZIP. Fetched with the session token (only the job's
 * client and developer may have it), then saved from memory.
 */
export function DownloadJobFiles({ jobId, filename }: { jobId: number; filename: string }) {
  const api = useApiClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setPending(true);
    setError(null);
    const result = await downloadJobFiles(api, jobId);
    setPending(false);
    if (!result.ok) return setError(`We couldn't download ${filename}. ${result.error.message}`);
    const url = URL.createObjectURL(result.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" disabled={pending} onClick={() => void download()} aria-label={`Download ${filename}`}>
        {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <DownloadIcon aria-hidden />}
        {pending ? "Downloading…" : "Download"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
