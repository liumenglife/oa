import { describe, expect, it, vi } from "vitest";

import { listCurrentUserNotifications } from "@/lib/notifications";

function client(result: { data?: unknown; error?: unknown } = { data: [], error: null }) {
  const order = vi.fn().mockResolvedValue({ data: result.data ?? [], error: result.error ?? null });
  const eq = vi.fn(() => ({ order }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  return { from, select, eq, order };
}

describe("notifications service", () => {
  it("lists notifications for the current user from the database", async () => {
    const testClient = client({
      data: [
        {
          id: "notice-1",
          recipient_id: "profile-1",
          document_id: "doc-1",
          approval_task_id: "task-1",
          title: "部门主管审批待办",
          body: "关于采购的请示需要处理。",
          read_at: null,
          created_at: "2026-05-04T09:30:00Z",
        },
      ],
    });

    await expect(listCurrentUserNotifications(testClient, "profile-1")).resolves.toEqual([
      {
        id: "notice-1",
        recipientId: "profile-1",
        documentId: "doc-1",
        approvalTaskId: "task-1",
        title: "部门主管审批待办",
        body: "关于采购的请示需要处理。",
        read: false,
        createdAt: "2026-05-04 09:30",
      },
    ]);

    expect(testClient.from).toHaveBeenCalledWith("notifications");
    expect(testClient.select).toHaveBeenCalledWith("id,recipient_id,document_id,approval_task_id,title,body,read_at,created_at");
    expect(testClient.eq).toHaveBeenCalledWith("recipient_id", "profile-1");
    expect(testClient.order).toHaveBeenCalledWith("created_at", { ascending: false });
  });

  it("does not query notifications without a current profile", async () => {
    const testClient = client();

    await expect(listCurrentUserNotifications(testClient, "")).resolves.toEqual([]);

    expect(testClient.from).not.toHaveBeenCalled();
  });

  it("throws a clear error when the notification query fails", async () => {
    const testClient = client({ error: { message: "permission denied" } });

    await expect(listCurrentUserNotifications(testClient, "profile-1")).rejects.toThrow("permission denied");
  });
});
