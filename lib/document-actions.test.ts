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

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { saveDocumentDraft, submitDocumentDraft, withdrawSubmittedDocument } from "@/lib/document-persistence";
import { saveDocumentDraftAction, submitDocumentDraftAction, withdrawSubmittedDocumentAction } from "@/lib/document-actions";

const mockedSession = vi.mocked(getCurrentSession);
const mockedCreateClient = vi.mocked(createSupabaseServerClient);
const mockedSaveDraft = vi.mocked(saveDocumentDraft);
const mockedSubmit = vi.mocked(submitDocumentDraft);
const mockedWithdraw = vi.mocked(withdrawSubmittedDocument);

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
});
