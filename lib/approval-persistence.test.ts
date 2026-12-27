import { describe, expect, it, vi } from "vitest";

import { approveDocumentTask, rejectDocumentTask } from "@/lib/approval-persistence";

function rpcClient(result: { data?: unknown; error?: unknown } = { data: { saved_document_id: "doc-1" }, error: null }) {
  return {
    rpc: vi.fn().mockResolvedValue({ data: result.data ?? null, error: result.error ?? null }),
  };
}

describe("approval persistence service", () => {
  it("approves the current pending task through the transactional RPC", async () => {
    const client = rpcClient({ data: { saved_document_id: "doc-1" } });

    await expect(approveDocumentTask(client, "profile-1", "task-1")).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(client.rpc).toHaveBeenCalledWith("approve_document_task", {
      actor_profile_id: "profile-1",
      task_id: "task-1",
    });
  });

  it("passes an optional approval comment when approving a task", async () => {
    const client = rpcClient({ data: { saved_document_id: "doc-1" } });

    await expect(approveDocumentTask(client, "profile-1", "task-1", "  同意采购  ")).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(client.rpc).toHaveBeenCalledWith("approve_document_task", {
      actor_profile_id: "profile-1",
      task_id: "task-1",
      comment: "同意采购",
    });
  });

  it("rejects the current pending task back to draft with a required comment", async () => {
    const client = rpcClient({ data: [{ saved_document_id: "doc-1" }] });

    await expect(rejectDocumentTask(client, "profile-1", "task-1", "  材料不完整  ")).resolves.toEqual({ ok: true, documentId: "doc-1" });

    expect(client.rpc).toHaveBeenCalledWith("reject_document_task", {
      actor_profile_id: "profile-1",
      task_id: "task-1",
      comment: "材料不完整",
    });
  });

  it("does not reject without a clear comment", async () => {
    const client = rpcClient();

    await expect(rejectDocumentTask(client, "profile-1", "task-1", " ")).resolves.toEqual({ ok: false, error: "驳回意见不能为空" });

    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("maps database permission and state failures to action errors", async () => {
    const client = rpcClient({ error: { message: "只能处理分配给当前用户的待办任务" } });

    await expect(approveDocumentTask(client, "profile-2", "task-1")).resolves.toEqual({
      ok: false,
      error: "只能处理分配给当前用户的待办任务",
    });
  });
});
