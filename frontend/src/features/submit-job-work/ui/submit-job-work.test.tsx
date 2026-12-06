import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkZip } from "../model/check-zip";
import { SubmitJobWork } from "./submit-job-work";

const api = vi.hoisted(() => ({ postForm: vi.fn() }));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
const toast = vi.fn();
vi.mock("@/shared/api/browser-client", () => ({ useApiClient: () => api }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/shared/lib/toast", () => ({ toast: (input: unknown) => toast(input) }));

const zip = () => new File(["PK\u0003\u0004 code"], "code.zip", { type: "application/zip" });

describe("checkZip", () => {
  it.each([
    [{ name: "code.ZIP", size: 10 }, null],
    [{ name: "code.rar", size: 10 }, "Upload your code as one .zip file."],
    [{ name: "code.zip", size: 0 }, "This file is empty."],
    [{ name: "code.zip", size: 10 * 1024 * 1024 + 1 }, "Files can be at most 10 MB."],
  ])("%o → %s", (file, message) => expect(checkZip(file)).toBe(message));
});

describe("SubmitJobWork", () => {
  beforeEach(() => {
    api.postForm.mockReset();
    router.refresh.mockReset();
    toast.mockClear();
  });

  it("asks for a file, and refuses anything but a ZIP before uploading", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<SubmitJobWork jobId={7} />);
    await user.click(screen.getByRole("button", { name: "Submit work" }));
    expect(screen.getByText("Choose your ZIP file.")).toBeInTheDocument();
    await user.upload(screen.getByLabelText(/^Your code/), new File(["hi"], "notes.txt"));
    expect(screen.getByText("Upload your code as one .zip file.")).toBeInTheDocument();
    expect(api.postForm).not.toHaveBeenCalled();
  });

  it("uploads the ZIP with the note, confirms it and refreshes the job", async () => {
    const user = userEvent.setup();
    api.postForm.mockResolvedValue({ ok: true, data: { id: 7, status: "submitted" } });
    render(<SubmitJobWork jobId={7} />);
    await user.upload(screen.getByLabelText(/^Your code/), zip());
    await user.type(screen.getByLabelText(/^Note for the client/), "Run npm start.");
    await user.click(screen.getByRole("button", { name: "Submit work" }));
    const [path, form] = api.postForm.mock.calls[0] as [string, FormData];
    expect(path).toBe("/api/jobs/7/submission/");
    expect((form.get("file") as File).name).toBe("code.zip");
    expect(form.get("note")).toBe("Run npm start.");
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Work submitted", tone: "success" }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("shows the API's reason on the file field", async () => {
    const user = userEvent.setup();
    api.postForm.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "x", fields: { file: ["This ZIP file has no files in it."] } },
    });
    render(<SubmitJobWork jobId={7} />);
    await user.upload(screen.getByLabelText(/^Your code/), zip());
    await user.click(screen.getByRole("button", { name: "Submit work" }));
    expect(await screen.findByText("This ZIP file has no files in it.")).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
