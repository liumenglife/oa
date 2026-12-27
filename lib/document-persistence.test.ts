import { describe, expect, it, vi } from "vitest";

import { saveDocumentDraft, submitDocumentDraft, withdrawSubmittedDocument } from "@/lib/document-persistence";

function rpcClient(result: { data?: unknown; error?: unknown } = { data: { saved_document_id: "doc-1" }, error: null }) {
  return {
    rpc: vi.fn().mockResolvedValue({ data: result.data ?? null, error: result.error ?? null }),
  };
}

describe("document persistence service", () => {
  it("saves a draft for the current profile through the transactional RPC", async () => {
    const client = rpcClient({ data: { saved_document_id: "doc-1" } });

    await expect(saveDocumentDraft(client, "profile-1", {
      title: "  关于采购的请示  ",
      body: "正文",
      urgency: "urgent",
    })).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(client.rpc).toHaveBeenCalledWith("save_document_draft", {
      actor_profile_id: "profile-1",
      target_document_id: null,
      template_key: "general_document",
      title: "关于采购的请示",
      body: "正文",
      urgency: "urgent",
    });
  });

  it("calls save_document_draft with database parameter names instead of template_id", async () => {
    const client = rpcClient({ data: { saved_document_id: "doc-1" } });

    await saveDocumentDraft(client, "profile-1", {
      title: "关于采购的请示",
      body: "正文",
      urgency: "normal",
    });

    const [, args] = client.rpc.mock.calls[0];
    expect(Object.keys(args)).toEqual(["actor_profile_id", "body", "target_document_id", "template_key", "title", "urgency"]);
    expect(args).toMatchObject({ template_key: "general_document" });
    expect(args).not.toHaveProperty("template_id");
  });

  it("accepts Supabase RPC table results returned as rows", async () => {
    const client = rpcClient({ data: [{ saved_document_id: "doc-1" }] });

    await expect(saveDocumentDraft(client, "profile-1", {
      title: "关于采购的请示",
      body: "正文",
      urgency: "normal",
    })).resolves.toEqual({ ok: true, documentId: "doc-1" });
  });

  it("rejects empty draft titles before writing", async () => {
    const client = rpcClient();

    await expect(saveDocumentDraft(client, "profile-1", {
      title: " ",
      body: "正文",
      urgency: "normal",
    })).resolves.toEqual({ ok: false, error: "公文标题不能为空" });

    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("submits only the creator owned draft or withdrawn document", async () => {
    const client = rpcClient({ data: { saved_document_id: "doc-1" } });

    await expect(submitDocumentDraft(client, "profile-1", "doc-1")).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(client.rpc).toHaveBeenCalledWith("submit_document_draft", {
      actor_profile_id: "profile-1",
      target_document_id: "doc-1",
    });
  });

  it("withdraws before department approval is handled", async () => {
    const client = rpcClient({ data: { saved_document_id: "doc-1" } });

    await expect(withdrawSubmittedDocument(client, "profile-1", "doc-1")).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(client.rpc).toHaveBeenCalledWith("withdraw_submitted_document", {
      actor_profile_id: "profile-1",
      target_document_id: "doc-1",
    });
  });

  it("maps database state and permission failures to action errors", async () => {
    const client = rpcClient({ error: { message: "只能撤回本人发起且部门审批未处理的公文" } });

    await expect(withdrawSubmittedDocument(client, "profile-1", "doc-1")).resolves.toEqual({
      ok: false,
      error: "只能撤回本人发起且部门审批未处理的公文",
    });
  });
});
