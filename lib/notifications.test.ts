import { describe, expect, it, vi } from "vitest";

import { extractNotificationDocumentTitle, listCurrentUserNotifications } from "@/lib/notifications";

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

  it("extracts document titles cleanly across all approval notification templates", () => {
    expect(
      extractNotificationDocumentTitle({
        title: "部门主管审批待办",
        body: "关于采购的请示 需要处理。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "行政终审待办",
        body: "关于采购的请示 需要终审。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "部门审批已通过",
        body: "关于采购的请示 已通过部门审批，已流转至行政终审。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "公文已通过",
        body: "关于申请采购Claude Pro账号的报告。 已终审通过。",
      }),
    ).toBe("关于申请采购Claude Pro账号的报告。");

    expect(
      extractNotificationDocumentTitle({
        title: "公文已撤回",
        body: "关于采购的请示 已由发起人撤回。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "公文已驳回",
        body: "关于采购的请示 已被驳回，请修改后重新提交。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "公文已退回起草",
        body: "关于采购的请示 已被退回起草节点，请修改后重新提交。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "公文抄送通知",
        body: "关于采购的请示 已抄送给您，可前往查看详情。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "审批转办待办",
        body: "关于采购的请示 已由 部门主管 转办给您处理。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "退回重审待办",
        body: "关于采购的请示 已退回至「部门主管审批」，需重新审批。",
      }),
    ).toBe("关于采购的请示");

    expect(
      extractNotificationDocumentTitle({
        title: "公文催办提醒",
        body: "关于采购的请示 已被发起人催办，请尽快处理。",
      }),
    ).toBe("关于采购的请示");
  });
});
