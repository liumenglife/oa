import type { DocumentStatus } from "@/lib/approval";
import { documentStatusLabels } from "@/lib/approval";
import type { Role } from "@/lib/permissions";

export type WorkbenchStatus = "todo" | "done" | "mine" | "draft";

export type WorkbenchItem = {
  id?: string;
  title?: string;
  status: WorkbenchStatus;
  documentStatus?: DocumentStatus;
  ownerId?: string;
  assigneeRole?: Role;
  creator?: string;
  step?: string;
  updatedAt?: string;
};

export type WorkbenchCounts = {
  todo: number;
  done: number;
  mine: number;
  drafts: number;
};

export const demoWorkbenchItems: WorkbenchItem[] = [
  {
    id: "doc-001",
    title: "关于第二季度办公用品采购的请示",
    status: "todo",
    documentStatus: "in_department_review",
    ownerId: "demo-employee",
    assigneeRole: "manager",
    creator: "普通员工",
    step: "部门主管审批",
    updatedAt: "2026-05-03 09:20",
  },
  {
    id: "doc-002",
    title: "关于发布员工行为规范的通知",
    status: "todo",
    documentStatus: "in_final_review",
    ownerId: "demo-manager",
    assigneeRole: "admin",
    creator: "部门主管",
    step: "行政终审",
    updatedAt: "2026-05-03 11:15",
  },
  {
    id: "doc-003",
    title: "关于会议室预约规则调整的说明",
    status: "done",
    documentStatus: "approved",
    ownerId: "demo-employee",
    assigneeRole: "manager",
    creator: "普通员工",
    step: "部门通过",
    updatedAt: "2026-05-03 12:30",
  },
  {
    id: "doc-004",
    title: "关于行政物资盘点安排的通知",
    status: "mine",
    documentStatus: "in_final_review",
    ownerId: "demo-manager",
    assigneeRole: "admin",
    creator: "部门主管",
    step: "行政终审",
    updatedAt: "2026-05-03 13:10",
  },
  {
    id: "doc-005",
    title: "关于新员工入职资料收集的请示",
    status: "draft",
    documentStatus: "draft",
    ownerId: "demo-employee",
    creator: "普通员工",
    step: "起草中",
    updatedAt: "2026-05-03 14:05",
  },
  {
    id: "doc-006",
    title: "关于部门周会纪要模板统一的请示",
    status: "draft",
    documentStatus: "draft",
    ownerId: "demo-manager",
    creator: "部门主管",
    step: "起草中",
    updatedAt: "2026-05-03 15:20",
  },
  {
    id: "doc-007",
    title: "关于管理员制度归档的终审记录",
    status: "done",
    documentStatus: "approved",
    ownerId: "demo-admin",
    assigneeRole: "admin",
    creator: "管理员",
    step: "终审通过",
    updatedAt: "2026-05-03 16:00",
  },
];

export function workbenchCounts(items: Pick<WorkbenchItem, "status">[]): WorkbenchCounts {
  return items.reduce<WorkbenchCounts>(
    (counts, item) => {
      if (item.status === "draft") {
        counts.drafts += 1;
      } else {
        counts[item.status] += 1;
      }

      return counts;
    },
    { todo: 0, done: 0, mine: 0, drafts: 0 },
  );
}

export function visibleWorkbenchItems(
  user: { id: string; role: Role } | null,
  status?: WorkbenchStatus,
): WorkbenchItem[] {
  if (!user) {
    return [];
  }

  return demoWorkbenchItems.filter((item) => {
    if (status && item.status !== status) {
      return false;
    }

    if (item.status === "todo") {
      return item.assigneeRole === user.role;
    }

    if (item.status === "done") {
      return item.assigneeRole === user.role || item.ownerId === user.id;
    }

    return item.ownerId === user.id;
  });
}

export function itemStatusLabel(item: WorkbenchItem) {
  return item.documentStatus ? documentStatusLabels[item.documentStatus] : "本地演示状态";
}
