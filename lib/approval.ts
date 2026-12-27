export type DocumentStatus =
  | "draft"
  | "in_department_review"
  | "in_final_review"
  | "in_review"
  | "approved"
  | "withdrawn"
  | "rejected";

export type ApprovalAction =
  | "save_draft"
  | "submit"
  | "approve_department"
  | "approve_final"
  | "reject_to_draft"
  | "withdraw";

const transitions: Partial<Record<DocumentStatus, Partial<Record<ApprovalAction, DocumentStatus>>>> = {
  draft: {
    save_draft: "draft",
    submit: "in_department_review",
  },
  in_department_review: {
    approve_department: "in_final_review",
    reject_to_draft: "draft",
    withdraw: "withdrawn",
  },
  in_final_review: {
    approve_final: "approved",
    reject_to_draft: "draft",
    withdraw: "withdrawn",
  },
};

export const documentStatusLabels: Record<DocumentStatus, string> = {
  draft: "草稿",
  in_department_review: "部门主管审批中",
  in_final_review: "行政终审中",
  in_review: "审批中",
  approved: "已完成",
  withdrawn: "已撤回",
  rejected: "已驳回",
};

export const approvalActionLabels: Record<ApprovalAction, string> = {
  save_draft: "保存草稿",
  submit: "提交审批",
  approve_department: "部门通过",
  approve_final: "终审通过",
  reject_to_draft: "驳回到起草",
  withdraw: "撤回",
};

export function nextDocumentStatus(status: DocumentStatus, action: ApprovalAction) {
  const nextStatus = transitions[status]?.[action];

  if (!nextStatus) {
    throw new Error(`Illegal document transition: ${status} -> ${action}`);
  }

  return nextStatus;
}

export function availableApprovalActions(status: DocumentStatus) {
  return Object.keys(transitions[status] ?? {}) as ApprovalAction[];
}
