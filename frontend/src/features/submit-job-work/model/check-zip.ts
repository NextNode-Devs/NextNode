import { JOB_LIMITS } from "@/entities/job";

/** Quick checks before uploading, so an obvious mistake doesn't wait on the
 * network. The API checks that it's a real ZIP with files in it. */
export function checkZip(file: { name: string; size: number }, maxBytes: number = JOB_LIMITS.fileBytes): string | null {
  const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (extension !== "zip") return "Upload your code as one .zip file.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxBytes) return `Files can be at most ${maxBytes / (1024 * 1024)} MB.`;
  return null;
}
