import type { WorkbenchItem } from "@/lib/workbench";

export type NotificationKind = "task_created" | "document_approved" | "document_rejected" | "draft_saved";

export type Notification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  recipientId: string;
  read: boolean;
  createdAt: string;
};

const notificationLabels: Record<NotificationKind, string> = {
  task_created: "新待办",
  document_approved: "审批通过",
  document_rejected: "审批驳回",
  draft_saved: "草稿保存",
};

export const demoNotifications: Notification[] = [
  {
    id: "notice-001",
    kind: "task_created",
    title: "你有一条新的部门审批待办",
    body: "关于第二季度办公用品采购的请示已进入部门主管审批。",
    recipientId: "demo-manager",
    read: false,
    createdAt: "2026-05-03 09:21",
  },
  {
    id: "notice-002",
    kind: "task_created",
    title: "你有一条新的行政终审待办",
    body: "关于发布员工行为规范的通知已进入行政终审。",
    recipientId: "demo-admin",
    read: false,
    createdAt: "2026-05-03 11:16",
  },
  {
    id: "notice-003",
    kind: "draft_saved",
    title: "草稿已保存",
    body: "关于新员工入职资料收集的请示保存在草稿箱。",
    recipientId: "demo-employee",
    read: true,
    createdAt: "2026-05-03 14:05",
  },
];

export function notificationTitle(kind: NotificationKind) {
  return notificationLabels[kind];
}

export function formatNotification(notification: Notification) {
  return `${notificationTitle(notification.kind)}：${notification.title}`;
}

export function notificationFromWorkbenchItem(item: WorkbenchItem, recipientId: string): Notification {
  return {
    id: `notice-${item.id ?? "local"}`,
    kind: item.status === "draft" ? "draft_saved" : item.status === "todo" ? "task_created" : "document_approved",
    title: item.title ?? "本地演示公文",
    body: `${item.step ?? "流程节点"} 已更新。`,
    recipientId,
    read: false,
    createdAt: item.updatedAt ?? "2026-05-03 00:00",
  };
}
