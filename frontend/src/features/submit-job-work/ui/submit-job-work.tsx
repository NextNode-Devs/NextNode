"use client";

import { Loader2Icon, UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { JOB_LIMITS, submitJobWork } from "@/entities/job";
import { useApiClient } from "@/shared/api/browser-client";
import { toast } from "@/shared/lib/toast";
import { FormField } from "@/shared/ui/molecules/form-field";
import { Button } from "@/shared/ui/shadcn/button";
import { Input } from "@/shared/ui/shadcn/input";
import { Textarea } from "@/shared/ui/shadcn/textarea";

import { checkZip } from "../model/check-zip";

/** The developer who took the job submits their code: one ZIP, and an optional note for the client. */
export function SubmitJobWork({ jobId }: { jobId: number }) {
  const api = useApiClient();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = file ? checkZip(file) : "Choose your ZIP file.";
    if (problem || !file) {
      setFileError(problem);
      input.current?.focus();
      return;
    }
    setPending(true);
    const result = await submitJobWork(api, jobId, file, note.trim());
    setPending(false);
    if (!result.ok) {
      const fields = result.error.fields;
      setNoteError(fields?.note?.[0] ?? null);
      setFileError(fields?.file?.[0] ?? (fields?.note ? null : result.error.message));
      return;
    }
    toast({ title: "Work submitted", description: "The client can download your code and approve it now.", tone: "success" });
    router.refresh();
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
      <FormField
        id="job-code"
        label="Your code (ZIP)"
        required
        error={fileError ?? undefined}
        hint={`One .zip file with all the code, up to ${JOB_LIMITS.fileBytes / (1024 * 1024)} MB. You can submit once.`}
      >
        {(aria) => (
          <Input
            {...aria}
            ref={input}
            type="file"
            required
            accept=".zip,application/zip"
            disabled={pending}
            onChange={(event) => {
              const chosen = event.target.files?.[0] ?? null;
              setFile(chosen);
              setFileError(chosen ? checkZip(chosen) : null);
            }}
          />
        )}
      </FormField>
      <FormField id="job-note" label="Note for the client" error={noteError ?? undefined} hint="What you changed and how to run it.">
        {(aria) => (
          <Textarea
            {...aria}
            rows={3}
            maxLength={JOB_LIMITS.note}
            disabled={pending}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setNoteError(null);
            }}
          />
        )}
      </FormField>
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <UploadIcon aria-hidden />}
        {pending ? "Submitting…" : "Submit work"}
      </Button>
    </form>
  );
}
