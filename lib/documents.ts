import type { DocumentStatus } from "@/lib/approval";

export type DocumentUrgency = "normal" | "urgent" | "critical";

export type ApprovalRecord = {
  actor: string;
  action: string;
  comment: string;
  actedAt: string;
};

export type OaDocument = {
  id: string;
  title: string;
  body: string;
  urgency: DocumentUrgency;
  status: DocumentStatus;
  creator: string;
  currentStep: string;
  attachments: string[];
  history: ApprovalRecord[];
};

export const urgencyLabels: Record<DocumentUrgency, string> = {
  normal: "普通",
  urgent: "紧急",
  critical: "特急",
};

export const demoDocuments: OaDocument[] = [
  {
    id: "doc-001",
    title: "关于第二季度办公用品采购的请示",
    body:
      "为保障各部门日常办公需要，拟统一采购打印耗材、会议用品与基础办公文具。请部门主管和行政终审确认预算与采购范围。",
    urgency: "urgent",
    status: "in_department_review",
    creator: "林晓晨",
    currentStep: "部门主管审批",
    attachments: ["采购清单占位.xlsx", "预算说明占位.pdf"],
    history: [
      {
        actor: "林晓晨",
        action: "提交审批",
        comment: "请审批第二季度采购计划。",
        actedAt: "2026-05-03 09:20",
      },
    ],
  },
  {
    id: "doc-002",
    title: "关于发布员工行为规范的通知",
    body: "通用公文正文示例，用于展示终审节点的审批页面和只读详情。",
    urgency: "normal",
    status: "in_final_review",
    creator: "周明",
    currentStep: "行政终审",
    attachments: ["制度草案占位.docx"],
    history: [
      {
        actor: "周明",
        action: "提交审批",
        comment: "提交制度草案。",
        actedAt: "2026-05-03 10:10",
      },
      {
        actor: "部门主管",
        action: "部门通过",
        comment: "内容完整，同意进入终审。",
        actedAt: "2026-05-03 11:15",
      },
    ],
  },
];

export function getDemoDocument(id: string) {
  return demoDocuments.find((document) => document.id === id) ?? demoDocuments[0];
}
