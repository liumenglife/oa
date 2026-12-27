import { describe, expect, it, vi } from "vitest";
import {
  addDocumentCcRecipients,
  listCcDocuments,
  markDocumentCcRead,
  remindDocumentApprovers,
} from "@/lib/cc-remind";

describe("抄送与 12 小时催办服务", () => {
  it("过滤草稿与已撤回单据并对同一文档抄送去重", async () => {
    const queryObj = {
      select: vi.fn(() => queryObj),
      eq: vi.fn(() => queryObj),
      order: vi.fn(() => queryObj),
      then: (resolve: (v: { data: unknown; error: null }) => void) =>
        Promise.resolve(
          resolve({
            data: [
              {
                id: "cc-1",
                document_id: "doc-1",
                source: "workflow",
                read_at: null,
                created_at: "2026-05-21T08:00:00Z",
                documents: {
                  id: "doc-1",
                  title: "设备采购请示",
                  urgency: "urgent",
                  status: "in_review",
                  current_step: "财务会签",
                  profiles: { name: "员工" },
                },
              },
              {
                id: "cc-dup",
                document_id: "doc-1",
                source: "manual",
                read_at: "2026-05-21T09:00:00Z",
                created_at: "2026-05-21T07:00:00Z",
                documents: {
                  id: "doc-1",
                  title: "设备采购请示",
                  urgency: "urgent",
                  status: "in_review",
                  current_step: "财务会签",
                  profiles: { name: "员工" },
                },
              },
              {
                id: "cc-draft",
                document_id: "doc-2",
                source: "manual",
                read_at: null,
                created_at: "2026-05-21T08:00:00Z",
                documents: {
                  id: "doc-2",
                  title: "已退回草稿",
                  urgency: "normal",
                  status: "draft",
                  current_step: "起草中",
                  profiles: { name: "员工" },
                },
              },
            ],
            error: null,
          }),
        ),
    };
    const client = { from: vi.fn(() => queryObj) };

    const items = await listCcDocuments(client, "p-cc");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      documentId: "doc-1",
      title: "设备采购请示",
      source: "workflow",
      read: false,
    });
  });

  it("调用追加抄送、标记已阅与 12 小时催办 RPC 并正确映射冷却错误", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: [{ added_count: 2 }], error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: [{ reminded_count: 1, next_available_at: "2026-05-21T20:00:00Z" }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: "同一待办 12 小时内仅允许催办 1 次，请于 11 小时 59 分钟后再试" },
      });

    const client = { rpc };

    await expect(
      addDocumentCcRecipients(client, "p-1", "doc-1", ["p-2", "p-3", "p-2"]),
    ).resolves.toEqual({ ok: true, addedCount: 2 });

    await expect(markDocumentCcRead(client, "p-2", "doc-1")).resolves.toEqual({ ok: true });

    await expect(remindDocumentApprovers(client, "p-1", "doc-1")).resolves.toEqual({
      ok: true,
      remindedCount: 1,
      nextAvailableAt: "2026-05-21 20:00",
    });

    await expect(remindDocumentApprovers(client, "p-1", "doc-1")).resolves.toEqual({
      ok: false,
      error: "同一待办 12 小时内仅允许催办 1 次，请于 11 小时 59 分钟后再试",
    });
  });
});
