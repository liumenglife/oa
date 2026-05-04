import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
}));

vi.mock("@/lib/document-persistence", () => ({
  saveDocumentDraft: vi.fn(),
  submitDocumentDraft: vi.fn(),
  withdrawSubmittedDocument: vi.fn(),
}));

vi.mock("@/lib/approval-persistence", () => ({
  approveDocumentTask: vi.fn(),
  rejectDocumentTask: vi.fn(),
}));

vi.mock("@/lib/attachment-persistence", () => ({
  createAttachmentDownloadUrl: vi.fn(),
  uploadDocumentAttachment: vi.fn(),
}));

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { saveDocumentDraft, submitDocumentDraft, withdrawSubmittedDocument } from "@/lib/document-persistence";
import { approveDocumentTask, rejectDocumentTask } from "@/lib/approval-persistence";
import { createAttachmentDownloadUrl, uploadDocumentAttachment } from "@/lib/attachment-persistence";
import { approveDocumentTaskAction, createAttachmentDownloadUrlAction, rejectDocumentTaskAction, saveDocumentDraftAction, submitDocumentDraftAction, uploadDocumentAttachmentAction, withdrawSubmittedDocumentAction } from "@/lib/document-actions";

const mockedSession = vi.mocked(getCurrentSession);
const mockedCreateClient = vi.mocked(createSupabaseServerClient);
const mockedSaveDraft = vi.mocked(saveDocumentDraft);
const mockedSubmit = vi.mocked(submitDocumentDraft);
const mockedWithdraw = vi.mocked(withdrawSubmittedDocument);
const mockedApproveTask = vi.mocked(approveDocumentTask);
const mockedRejectTask = vi.mocked(rejectDocumentTask);
const mockedUploadAttachment = vi.mocked(uploadDocumentAttachment);
const mockedCreateDownloadUrl = vi.mocked(createAttachmentDownloadUrl);

function formData(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedSession.mockResolvedValue({ user: { id: "profile-1", name: "员工", email: "e@example.com", role: "employee" } });
  mockedCreateClient.mockResolvedValue({} as Awaited<ReturnType<typeof createSupabaseServerClient>>);
});

describe("document actions", () => {
  it("redirects unauthenticated users before mutating documents", async () => {
    mockedSession.mockResolvedValue({ user: null });

    await expect(saveDocumentDraftAction(formData({ title: "标题" }))).rejects.toThrow("REDIRECT:/login");
    expect(mockedSaveDraft).not.toHaveBeenCalled();
  });

  it("saves a draft for the logged in profile and revalidates document lists", async () => {
    mockedSaveDraft.mockResolvedValue({ ok: true, documentId: "doc-1" });

    await expect(saveDocumentDraftAction(formData({ title: "标题", body: "正文", urgency: "urgent" }))).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(mockedSaveDraft).toHaveBeenCalledWith({}, "profile-1", {
      documentId: null,
      title: "标题",
      body: "正文",
      urgency: "urgent",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/documents/drafts");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/mine");
  });

  it("submits a logged in user's draft and revalidates tracked views", async () => {
    mockedSubmit.mockResolvedValue({ ok: true, documentId: "doc-1" });

    await expect(submitDocumentDraftAction(formData({ documentId: "doc-1" }))).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(mockedSubmit).toHaveBeenCalledWith({}, "profile-1", "doc-1");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/drafts");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/mine");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/doc-1");
  });

  it("withdraws a logged in user's pending department review document", async () => {
    mockedWithdraw.mockResolvedValue({ ok: true, documentId: "doc-1" });

    await expect(withdrawSubmittedDocumentAction(formData({ documentId: "doc-1" }))).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(mockedWithdraw).toHaveBeenCalledWith({}, "profile-1", "doc-1");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/mine");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/doc-1");
  });

  it("approves a logged in user's assigned task and revalidates task views", async () => {
    mockedApproveTask.mockResolvedValue({ ok: true, documentId: "doc-1" });

    await expect(approveDocumentTaskAction(formData({ taskId: "task-1" }))).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(mockedApproveTask).toHaveBeenCalledWith({}, "profile-1", "task-1");
    expect(revalidatePath).toHaveBeenCalledWith("/tasks/todo");
    expect(revalidatePath).toHaveBeenCalledWith("/tasks/done");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/doc-1");
  });

  it("rejects a logged in user's assigned task and revalidates editable document views", async () => {
    mockedRejectTask.mockResolvedValue({ ok: true, documentId: "doc-1" });

    await expect(rejectDocumentTaskAction(formData({ taskId: "task-1", comment: "材料不完整" }))).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(mockedRejectTask).toHaveBeenCalledWith({}, "profile-1", "task-1", "材料不完整");
    expect(revalidatePath).toHaveBeenCalledWith("/tasks/todo");
    expect(revalidatePath).toHaveBeenCalledWith("/tasks/done");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/drafts");
    expect(revalidatePath).toHaveBeenCalledWith("/documents/mine");
  });

  it("uploads a document attachment for the logged in profile and revalidates the detail page", async () => {
    mockedUploadAttachment.mockResolvedValue({ ok: true, attachmentId: "att-1", documentId: "doc-1" });

    await expect(uploadDocumentAttachmentAction(formData({ documentId: "doc-1", file: "ignored" }))).resolves.toEqual({ ok: true, attachmentId: "att-1", documentId: "doc-1" });

    expect(mockedUploadAttachment).toHaveBeenCalledWith({}, "profile-1", "doc-1", expect.any(File));
    expect(revalidatePath).toHaveBeenCalledWith("/documents/doc-1");
  });

  it("creates a signed attachment download URL for the logged in profile", async () => {
    mockedCreateDownloadUrl.mockResolvedValue({ ok: true, url: "https://signed.example/file.txt" });

    await expect(createAttachmentDownloadUrlAction(formData({ attachmentId: "att-1" }))).resolves.toEqual({ ok: true, url: "https://signed.example/file.txt" });

    expect(mockedCreateDownloadUrl).toHaveBeenCalledWith({}, "profile-1", "att-1");
  });
});
