import type { DocumentStatus } from "@/lib/approval";
import type { DocumentUrgency } from "@/lib/documents";
import type { OrgNodeType } from "@/lib/org-tree";

export type BpmNodeType =
  | "start"
  | "approval"
  | "cc"
  | "condition"
  | "parallel_split"
  | "parallel_join"
  | "end";

export type BpmApprovalMode = "serial" | "parallel" | "countersign";

export type BpmEmptyAssigneeStrategy = "error" | "fallback_admin" | "auto_skip";

export type BpmAssigneeRule =
  | {
      type: "direct_manager";
      fallbackToCurrentDepartmentLeader?: boolean;
    }
  | {
      type: "department_leader_by_depth";
      /** 1 表示根机构下的一级部门，2 表示二级部门，依此类推 */
      targetDepth: number;
    }
  | {
      type: "current_department_leader";
    }
  | {
      type: "reporting_chain";
      /** 从发起人直属领导起步，向上追溯直到该深度部门负责人（默认 1，即一级部门） */
      stopAtDepth?: number;
      includeDirectManager?: boolean;
    }
  | {
      type: "position";
      positionId: string;
    }
  | {
      type: "role_line";
      roleKey: string;
      /** all 表示角色线全部在职成员（默认），first 表示按顺序取首位 */
      selectionMode?: "all" | "first";
    }
  | {
      type: "specific_users";
      profileIds: string[];
    };

export type BpmConditionOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "in"
  | "not_in"
  | "contains"
  | "is_empty"
  | "not_empty";

export type BpmConditionClause = {
  field: string;
  operator: BpmConditionOperator;
  value?: string | number | boolean | string[] | number[] | null;
};

export type BpmConditionExpression = {
  logic?: "and" | "or";
  clauses: BpmConditionClause[];
};

export type BpmNodePosition = {
  x: number;
  y: number;
};

export type BpmGraphNode = {
  id: string;
  type: BpmNodeType;
  name: string;
  position: BpmNodePosition;
  approvalMode?: BpmApprovalMode;
  assigneeRule?: BpmAssigneeRule;
  emptyAssigneeStrategy?: BpmEmptyAssigneeStrategy;
  allowSelfApprove?: boolean;
};

export type BpmGraphEdge = {
  id: string;
  source: string;
  target: string;
  label?: string;
  condition?: BpmConditionExpression;
  isDefault?: boolean;
  priority?: number;
};

export type BpmWorkflowGraph = {
  version: number;
  nodes: BpmGraphNode[];
  edges: BpmGraphEdge[];
};

export type OrgDirectoryDepartment = {
  id: string;
  name: string;
  orgType: OrgNodeType;
  parentId: string | null;
  managerId: string | null;
  sortOrder: number;
};

export type OrgDirectoryPosition = {
  id: string;
  name: string;
  departmentId: string;
  parentPositionId: string | null;
  description: string;
};

export type OrgDirectoryProfile = {
  id: string;
  name: string;
  email?: string;
  departmentId: string | null;
  directManagerId: string | null;
  roleKeys: string[];
  positionIds: string[];
};

export type OrgDirectoryRole = {
  id: string;
  key: string;
  name: string;
  description: string | null;
};

export type OrgDirectorySnapshot = {
  departments: OrgDirectoryDepartment[];
  positions: OrgDirectoryPosition[];
  profiles: OrgDirectoryProfile[];
  roles: OrgDirectoryRole[];
};

export type BpmEvaluationContext = {
  documentId: string;
  title: string;
  urgency: DocumentUrgency;
  creatorId: string;
  formData: Record<string, unknown>;
  directory: OrgDirectorySnapshot;
};

export type WorkflowInstanceStatus =
  | "running"
  | "completed"
  | "returned_to_draft"
  | "withdrawn"
  | "terminated";

export type WorkflowNodeRunStatus = "active" | "completed" | "returned" | "cancelled";

export type ApprovalTaskStatus =
  | "pending"
  | "waiting"
  | "approved"
  | "rejected"
  | "returned"
  | "transferred"
  | "withdrawn"
  | "skipped"
  | "cancelled";

export type WorkflowNodeRunState = {
  id: string;
  nodeId: string;
  nodeType: BpmNodeType;
  nodeName: string;
  approvalMode: BpmApprovalMode | null;
  status: WorkflowNodeRunStatus;
  metadata: Record<string, unknown>;
};

export type ApprovalTaskState = {
  id: string;
  nodeRunId: string | null;
  assigneeId: string;
  stepKey: string;
  stepName: string | null;
  sequenceNo: number;
  taskStatus: ApprovalTaskStatus;
  decision: string | null;
  comment: string | null;
};

export type BpmInsertNodeRun = {
  id: string;
  nodeId: string;
  nodeType: BpmNodeType;
  nodeName: string;
  approvalMode?: BpmApprovalMode | null;
  status: WorkflowNodeRunStatus;
  metadata?: Record<string, unknown>;
};

export type BpmUpdateNodeRun = {
  id: string;
  status?: WorkflowNodeRunStatus;
  metadata?: Record<string, unknown>;
};

export type BpmInsertTask = {
  id: string;
  nodeRunId: string;
  assigneeId: string;
  stepKey: string;
  stepName: string;
  sequenceNo: number;
  taskStatus: "pending" | "waiting";
};

export type BpmUpdateTask = {
  id: string;
  taskStatus?: ApprovalTaskStatus;
  decision?: string | null;
  comment?: string;
  markActed?: boolean;
};

export type BpmInsertCcRecipient = {
  nodeRunId: string;
  recipientId: string;
  source: "workflow" | "manual";
};

export type BpmNotificationCommand = {
  recipientId: string;
  approvalTaskId?: string | null;
  title: string;
  body: string;
};

export type BpmAuditLogCommand = {
  action: string;
  details: Record<string, unknown>;
};

export type BpmTransitionPlan = {
  instanceId: string;
  instanceStatus: WorkflowInstanceStatus;
  documentStatus: DocumentStatus;
  currentStep: string;
  currentTaskId: string | null;
  allowSelfApprove?: boolean;
  insertNodeRuns: BpmInsertNodeRun[];
  updateNodeRuns: BpmUpdateNodeRun[];
  insertTasks: BpmInsertTask[];
  updateTasks: BpmUpdateTask[];
  insertCcRecipients: BpmInsertCcRecipient[];
  notifications: BpmNotificationCommand[];
  auditLogs: BpmAuditLogCommand[];
};

export const bpmNodeTypeLabels: Record<BpmNodeType, string> = {
  start: "开始节点",
  approval: "人工审批",
  cc: "自动抄送",
  condition: "条件分支",
  parallel_split: "并行分支",
  parallel_join: "并行汇聚",
  end: "结束节点",
};

export const bpmApprovalModeLabels: Record<BpmApprovalMode, string> = {
  serial: "串行",
  parallel: "并行",
  countersign: "会签",
};

export const bpmAssigneeRuleLabels: Record<BpmAssigneeRule["type"], string> = {
  direct_manager: "直属领导",
  department_leader_by_depth: "组织树第 N 级部门负责人",
  current_department_leader: "本部门负责人",
  reporting_chain: "逐级向上汇报链",
  position: "指定岗位",
  role_line: "业务角色线",
  specific_users: "指定人员",
};

export const bpmNodeRunStatusLabels: Record<WorkflowNodeRunStatus, string> = {
  active: "处理中",
  completed: "已完成",
  returned: "已退回",
  cancelled: "已取消",
};
