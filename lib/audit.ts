import type { ApprovalAction } from "@/lib/approval";
import { approvalActionLabels } from "@/lib/approval";

export type AuditEventType =
  | "document.created"
  | "document.submitted"
  | "approval.decided"
  | "document.withdrawn"
  | "notification.sent";

export type AuditEvent = {
  id: string;
  type: AuditEventType;
  actorId: string;
  targetId: string;
  summary: string;
  occurredAt: string;
};

export const demoAuditEvents: AuditEvent[] = [
  {
    id: "audit-001",
    type: "document.submitted",
    actorId: "demo-employee",
    targetId: "doc-001",
    summary: "普通员工提交公文并生成部门主管待办。",
    occurredAt: "2026-05-03 09:20",
  },
  {
    id: "audit-002",
    type: "approval.decided",
    actorId: "demo-manager",
    targetId: "doc-002",
    summary: "部门主管审批通过，流转到行政终审。",
    occurredAt: "2026-05-03 11:15",
  },
];

export function auditEventForApproval(input: {
  id: string;
  actorId: string;
  documentId: string;
  action: ApprovalAction;
  occurredAt: string;
}): AuditEvent {
  return {
    id: input.id,
    type: input.action === "withdraw" ? "document.withdrawn" : "approval.decided",
    actorId: input.actorId,
    targetId: input.documentId,
    summary: approvalActionLabels[input.action],
    occurredAt: input.occurredAt,
  };
}

export function formatAuditEvent(event: AuditEvent) {
  return `${event.occurredAt} ${event.summary}`;
}
