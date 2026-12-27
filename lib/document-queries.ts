import { documentStatusLabels, type DocumentStatus } from "@/lib/approval";
import { normalizePublishConfig, type DocumentPublishConfig } from "@/lib/bpm/free-flow";
import type { BpmApprovalMode, BpmNodeType, BpmWorkflowGraph, WorkflowNodeRunStatus } from "@/lib/bpm/types";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import { normalizeTemplateFields, type WorkflowFlowMode, type WorkflowTemplateField } from "@/lib/workflow-templates";

export type DocumentListItem = {
  id: string;
  title: string;
  body: string;
  urgency: DocumentUrgency;
  status: DocumentStatus;
  creatorName: string;
  currentStep: string;
  updatedAt: string;
  canSubmit: boolean;
  canWithdraw: boolean;
};

export type DocumentAttachmentItem = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
};

export type WorkflowTrajectoryTaskItem = {
  id: string;
  assigneeName: string;
  delegatedFromName?: string;
  sequenceNo: number;
  status: string;
  decision: string | null;
  comment: string;
  actedAt: string;
};

export type ReturnableWorkflowNode = {
  nodeId: string;
  nodeName: string;
};

export type WorkflowTrajectoryNode = {
  id: string;
  nodeId: string;
  nodeType: BpmNodeType;
  nodeName: string;
  approvalMode: BpmApprovalMode | null;
  status: WorkflowNodeRunStatus;
  enteredAt: string;
  completedAt: string | null;
  note: string;
  ccRecipientNames: string[];
  tasks: WorkflowTrajectoryTaskItem[];
};

export type DocumentCcItem = {
  id: string;
  recipientId: string;
  recipientName: string;
  source: "workflow" | "manual";
  read: boolean;
  createdAt: string;
};

export type DocumentDetail = DocumentListItem & {
  creatorId?: string;
  currentTaskId: string | null;
  currentTaskStepKey?: string | null;
  canApprove: boolean;
  canAddCc?: boolean;
  canRemind?: boolean;
  isUnreadCc?: boolean;
  attachments: DocumentAttachmentItem[];
  templateKey?: string;
  templateName?: string;
  templateFlowMode?: WorkflowFlowMode;
  templateFields?: WorkflowTemplateField[];
  formData?: Record<string, unknown>;
  publishConfig?: DocumentPublishConfig;
  workflowGraph?: BpmWorkflowGraph;
  workflowNodes?: WorkflowTrajectoryNode[];
  returnableNodes?: ReturnableWorkflowNode[];
  ccRecipients?: DocumentCcItem[];
  history: {
    id: string;
    actor: string;
    action: string;
    comment: string;
    actedAt: string;
    stepName?: string;
  }[];
};

export type ApprovalTaskListItem = {
  id: string;
  documentId: string;
  title: string;
  urgency: DocumentUrgency;
  status: DocumentStatus;
  stepKey: string;
  currentStep: string;
  creatorName: string;
  handledAt: string;
  decision: string;
};

type DocumentTemplateEmbed = {
  key?: string | null;
  name?: string | null;
  flow_mode?: string | null;
  fields?: unknown;
  workflow_graph?: unknown;
};

type DocumentRow = {
  id: string;
  title: string;
  body: string;
  urgency: DocumentUrgency;
  status: DocumentStatus;
  current_step: string | null;
  updated_at: string;
  creator_id: string;
  current_task_id?: string | null;
  active_instance_id?: string | null;
  form_data?: Record<string, unknown> | null;
  custom_workflow_graph?: unknown;
  publish_config?: unknown;
  document_templates?: DocumentTemplateEmbed | DocumentTemplateEmbed[] | null;
  profiles?: { name?: string } | { name?: string }[] | null;
};

type ApprovalTaskRow = {
  id: string;
  assignee_id: string;
  step_key: string;
  step_name?: string | null;
  node_run_id?: string | null;
  sequence_no?: number | null;
  delegated_from_id?: string | null;
  task_status: string;
  decision: string | null;
  comment: string | null;
  acted_at: string | null;
  profiles?: { name?: string } | { name?: string }[] | null;
  delegated_from?: { name?: string } | { name?: string }[] | null;
};

type WorkflowNodeRunRow = {
  id: string;
  instance_id: string;
  node_id: string;
  node_type: BpmNodeType;
  node_name: string;
  approval_mode: BpmApprovalMode | null;
  status: WorkflowNodeRunStatus;
  metadata?: Record<string, unknown> | null;
  entered_at: string;
  completed_at: string | null;
};

type DocumentCcRecipientRow = {
  id: string;
  node_run_id: string | null;
  recipient_id: string;
  source?: "workflow" | "manual" | null;
  read_at?: string | null;
  created_at?: string | null;
  profiles?: { name?: string } | { name?: string }[] | null;
};

type ApprovalTaskListRow = {
  id: string;
  document_id: string;
  step_key: string;
  task_status: string;
  decision?: string | null;
  created_at?: string | null;
  acted_at?: string | null;
  documents?: {
    id?: string;
    title?: string;
    urgency?: DocumentUrgency;
    status?: DocumentStatus;
    current_step?: string | null;
    profiles?: { name?: string } | { name?: string }[] | null;
  } | null;
};

type AttachmentRow = {
  id: string;
  file_name: string;
  content_type?: string | null;
  size_bytes?: number | null;
};

type QueryResult<T> = PromiseLike<{ data: T | null; error: unknown }>;
type DocumentQuery = {
  select: (columns?: string) => DocumentQuery;
  eq: (column: string, value: string) => DocumentQuery;
  in: (column: string, values: string[]) => DocumentQuery;
  order: (column: string, options?: { ascending?: boolean }) => DocumentQuery;
  maybeSingle: () => Promise<{ data: unknown; error: unknown }>;
} & QueryResult<unknown>;

export type DocumentQueryClient = {
  from: (table: string) => unknown;
};

function query(value: unknown) {
  return value as DocumentQuery;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "数据库查询失败";
}

function profileName(row: { profiles?: { name?: string } | { name?: string }[] | null }) {
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return profile?.name ?? "未知用户";
}

function formatDate(value: string | null) {
  return value ? value.replace("T", " ").slice(0, 16) : "未处理";
}

function listItem(row: DocumentRow, profileId?: string): DocumentListItem {
  const isCreator = !profileId || row.creator_id === profileId;
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    urgency: row.urgency,
    status: row.status,
    creatorName: profileName(row),
    currentStep: row.current_step ?? documentStatusLabels[row.status],
    updatedAt: formatDate(row.updated_at),
    canSubmit: isCreator && (row.status === "draft" || row.status === "withdrawn"),
    canWithdraw: isCreator && (row.status === "in_department_review" || row.status === "in_review"),
  };
}

function taskItem(row: ApprovalTaskListRow): ApprovalTaskListItem {
  const document = row.documents ?? {};
  const status = document.status ?? "draft";

  return {
    id: row.id,
    documentId: document.id ?? row.document_id,
    title: document.title ?? "未命名公文",
    urgency: document.urgency ?? "normal",
    status,
    stepKey: row.step_key,
    currentStep: document.current_step ?? documentStatusLabels[status],
    creatorName: profileName({ profiles: document.profiles }),
    handledAt: formatDate(row.acted_at ?? row.created_at ?? null),
    decision: row.decision ?? row.task_status,
  };
}

async function readRows<T>(request: QueryResult<unknown>) {
  const { data, error } = (await request) as { data: T[] | null; error: unknown };
  if (error) {
    throw new Error(errorMessage(error));
  }
  return data ?? [];
}

export async function listDraftDocuments(client: DocumentQueryClient, profileId: string) {
  const rows = await readRows<DocumentRow>(
    query(client.from("documents"))
      .select("id,title,body,urgency,status,current_step,updated_at,creator_id,profiles(name)")
      .eq("creator_id", profileId)
      .in("status", ["draft", "withdrawn"])
      .order("updated_at", { ascending: false }),
  );

  return rows.map((row) => listItem(row, profileId));
}

export async function listMyDocuments(client: DocumentQueryClient, profileId: string) {
  const rows = await readRows<DocumentRow>(
    query(client.from("documents"))
      .select("id,title,body,urgency,status,current_step,updated_at,creator_id,profiles(name)")
      .eq("creator_id", profileId)
      .order("updated_at", { ascending: false }),
  );

  return rows.map((row) => listItem(row, profileId));
}

export async function listTodoApprovalTasks(client: DocumentQueryClient, profileId: string) {
  const rows = await readRows<ApprovalTaskListRow>(
    query(client.from("approval_tasks"))
      .select("id,document_id,step_key,task_status,created_at,documents!approval_tasks_document_id_fkey(id,title,urgency,status,current_step,profiles(name))")
      .eq("assignee_id", profileId)
      .eq("task_status", "pending")
      .order("created_at", { ascending: false }),
  );

  return rows
    .map(taskItem)
    .filter(
      (item) =>
        item.status === "in_department_review" ||
        item.status === "in_final_review" ||
        item.status === "in_review",
    );
}

export async function listDoneApprovalTasks(client: DocumentQueryClient, profileId: string) {
  const rows = await readRows<ApprovalTaskListRow>(
    query(client.from("approval_tasks"))
      .select("id,document_id,step_key,task_status,decision,acted_at,documents!approval_tasks_document_id_fkey(id,title,urgency,status,current_step,profiles(name))")
      .eq("assignee_id", profileId)
      .in("task_status", ["approved", "rejected", "returned", "transferred"])
      .order("acted_at", { ascending: false }),
  );

  return rows.map(taskItem);
}

function buildNodeRunNote(row: WorkflowNodeRunRow): string {
  const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  if (meta.skipped === true) {
    return typeof meta.reason === "string" && meta.reason ? meta.reason : "未匹配到处理人，已自动跳过";
  }
  if (row.node_type === "condition") {
    const label = typeof meta.matchedEdgeLabel === "string" && meta.matchedEdgeLabel ? meta.matchedEdgeLabel : "";
    return label ? `命中条件分支：${label}` : "已完成条件判断";
  }
  if (row.node_type === "parallel_split") {
    const branches = Array.isArray(meta.branchTargetNodeIds) ? meta.branchTargetNodeIds.length : 0;
    return branches > 0 ? `已同时发起 ${branches} 条并行分支` : "已发起并行分支";
  }
  if (row.node_type === "parallel_join") {
    const required = Array.isArray(meta.requiredFromNodeIds) ? meta.requiredFromNodeIds.length : 0;
    const arrived = Array.isArray(meta.arrivedFromNodeIds) ? meta.arrivedFromNodeIds.length : 0;
    if (required > 0) {
      return row.status === "completed"
        ? `全部 ${required} 条并行分支已汇合`
        : `等待并行分支汇合（已完成 ${arrived}/${required}）`;
    }
  }
  if (meta.fallbackUsed === true && typeof meta.reason === "string") {
    return meta.reason;
  }
  return "";
}

function extractWorkflowGraph(raw: unknown): BpmWorkflowGraph | undefined {
  if (
    raw &&
    typeof raw === "object" &&
    "nodes" in raw &&
    "edges" in raw &&
    Array.isArray((raw as BpmWorkflowGraph).nodes) &&
    Array.isArray((raw as BpmWorkflowGraph).edges)
  ) {
    return raw as BpmWorkflowGraph;
  }
  return undefined;
}

export async function getDocumentDetail(client: DocumentQueryClient, documentId: string, profileId: string): Promise<DocumentDetail | null> {
  const result = await query(client.from("documents"))
    .select("id,title,body,urgency,status,current_step,current_task_id,active_instance_id,form_data,custom_workflow_graph,publish_config,updated_at,creator_id,profiles(name),document_templates(key,name,flow_mode,fields,workflow_graph)")
    .eq("id", documentId)
    .maybeSingle();

  if (result.error) {
    throw new Error(errorMessage(result.error));
  }
  if (!result.data) {
    return null;
  }

  const docRow = result.data as DocumentRow;
  const embeddedTemplate = Array.isArray(docRow.document_templates)
    ? docRow.document_templates[0]
    : docRow.document_templates;
  const templateKey = embeddedTemplate?.key ?? undefined;
  const templateName = embeddedTemplate?.name ?? undefined;
  const templateFlowMode: WorkflowFlowMode | undefined = embeddedTemplate
    ? embeddedTemplate.flow_mode === "free_flow"
      ? "free_flow"
      : "fixed"
    : undefined;
  const templateFields = embeddedTemplate
    ? normalizeTemplateFields(embeddedTemplate.fields, templateKey)
    : undefined;
  const publishConfig = docRow.publish_config
    ? normalizePublishConfig(docRow.publish_config)
    : undefined;
  let workflowGraph =
    extractWorkflowGraph(docRow.custom_workflow_graph) ??
    extractWorkflowGraph(embeddedTemplate?.workflow_graph);

  const [attachments, tasks] = await Promise.all([
    readRows<AttachmentRow>(query(client.from("attachments")).select("id,file_name,content_type,size_bytes").eq("document_id", documentId).order("created_at", { ascending: true })),
    readRows<ApprovalTaskRow>(query(client.from("approval_tasks")).select("id,assignee_id,step_key,step_name,node_run_id,sequence_no,delegated_from_id,task_status,decision,comment,acted_at,profiles!approval_tasks_assignee_id_fkey(name),delegated_from:profiles!approval_tasks_delegated_from_id_fkey(name)").eq("document_id", documentId).order("created_at", { ascending: true })),
  ]);

  let workflowNodes: WorkflowTrajectoryNode[] | undefined;
  let returnableNodes: ReturnableWorkflowNode[] | undefined;
  let ccRecipients: DocumentCcItem[] | undefined;
  let instanceHasHandledTask = false;

  if (docRow.active_instance_id) {
    const [instanceRes, nodeRuns, ccRows] = await Promise.all([
      query(client.from("workflow_instances"))
        .select("graph_snapshot")
        .eq("id", docRow.active_instance_id)
        .maybeSingle(),
      readRows<WorkflowNodeRunRow>(
        query(client.from("workflow_node_runs"))
          .select("id,instance_id,node_id,node_type,node_name,approval_mode,status,metadata,entered_at,completed_at")
          .eq("instance_id", docRow.active_instance_id)
          .order("entered_at", { ascending: true }),
      ),
      readRows<DocumentCcRecipientRow>(
        query(client.from("document_cc_recipients"))
          .select("id,node_run_id,recipient_id,source,read_at,created_at,profiles!document_cc_recipients_recipient_id_fkey(name)")
          .eq("document_id", documentId)
          .order("created_at", { ascending: true }),
      ),
    ]);

    const snapshotGraph = extractWorkflowGraph(
      (instanceRes.data as { graph_snapshot?: unknown } | null)?.graph_snapshot,
    );
    if (snapshotGraph) {
      workflowGraph = snapshotGraph;
    }

    const instanceRunIds = new Set(nodeRuns.map((nr) => nr.id));
    instanceHasHandledTask = tasks.some(
      (task) =>
        task.node_run_id &&
        instanceRunIds.has(task.node_run_id) &&
        ["approved", "rejected", "returned", "transferred"].includes(task.task_status),
    );

    const tasksByRunId = new Map<string, WorkflowTrajectoryTaskItem[]>();
    for (const task of tasks) {
      if (!task.node_run_id || !instanceRunIds.has(task.node_run_id)) {
        continue;
      }
      const list = tasksByRunId.get(task.node_run_id) ?? [];
      const delegatedProfile = Array.isArray(task.delegated_from)
        ? task.delegated_from[0]
        : task.delegated_from;
      list.push({
        id: task.id,
        assigneeName: profileName(task),
        ...(delegatedProfile?.name ? { delegatedFromName: delegatedProfile.name } : {}),
        sequenceNo: task.sequence_no ?? 1,
        status: task.task_status,
        decision: task.decision,
        comment: task.comment ?? "",
        actedAt: formatDate(task.acted_at),
      });
      tasksByRunId.set(task.node_run_id, list);
    }

    const ccNamesByRunId = new Map<string, string[]>();
    const ccList: DocumentCcItem[] = [];
    for (const cc of ccRows) {
      ccList.push({
        id: cc.id,
        recipientId: cc.recipient_id,
        recipientName: profileName(cc),
        source: cc.source === "manual" ? "manual" : "workflow",
        read: Boolean(cc.read_at),
        createdAt: formatDate(cc.created_at ?? null),
      });
      if (!cc.node_run_id || !instanceRunIds.has(cc.node_run_id)) {
        continue;
      }
      const list = ccNamesByRunId.get(cc.node_run_id) ?? [];
      list.push(profileName(cc));
      ccNamesByRunId.set(cc.node_run_id, list);
    }
    ccRecipients = ccList;

    workflowNodes = nodeRuns.map((nr) => ({
      id: nr.id,
      nodeId: nr.node_id,
      nodeType: nr.node_type,
      nodeName: nr.node_name,
      approvalMode: nr.approval_mode,
      status: nr.status,
      enteredAt: formatDate(nr.entered_at),
      completedAt: nr.completed_at ? formatDate(nr.completed_at) : null,
      note: buildNodeRunNote(nr),
      ccRecipientNames: ccNamesByRunId.get(nr.id) ?? [],
      tasks: (tasksByRunId.get(nr.id) ?? []).sort((a, b) => a.sequenceNo - b.sequenceNo),
    }));

    const activeApprovalNodeIds = new Set(
      nodeRuns.filter((nr) => nr.node_type === "approval" && nr.status === "active").map((nr) => nr.node_id),
    );
    const seenReturnable = new Set<string>();
    returnableNodes = [];
    for (const nr of nodeRuns) {
      if (
        nr.node_type === "approval" &&
        nr.status === "completed" &&
        !activeApprovalNodeIds.has(nr.node_id) &&
        !seenReturnable.has(nr.node_id)
      ) {
        seenReturnable.add(nr.node_id);
        returnableNodes.push({ nodeId: nr.node_id, nodeName: nr.node_name });
      }
    }
  }

  const myPendingTask = tasks.find(
    (task) => task.assignee_id === profileId && task.task_status === "pending",
  );
  const currentTaskId = myPendingTask?.id ?? docRow.current_task_id ?? null;
  const currentTaskStepKey = myPendingTask?.step_key ?? null;
  const baseItem = listItem(docRow, profileId);

  const canWithdraw = docRow.active_instance_id
    ? docRow.creator_id === profileId &&
      (docRow.status === "in_department_review" ||
        docRow.status === "in_final_review" ||
        docRow.status === "in_review") &&
      !instanceHasHandledTask
    : baseItem.canWithdraw;

  const isInReview =
    docRow.status === "in_department_review" ||
    docRow.status === "in_final_review" ||
    docRow.status === "in_review";
  const isParticipant =
    docRow.creator_id === profileId ||
    tasks.some(
      (task) =>
        task.assignee_id === profileId &&
        ["pending", "approved", "rejected", "returned", "transferred"].includes(task.task_status),
    );
  const canAddCc = docRow.status !== "draft" && docRow.status !== "withdrawn" && isParticipant;
  const canRemind = isInReview && docRow.creator_id === profileId;
  const isUnreadCc = Boolean(
    ccRecipients?.some((cc) => cc.recipientId === profileId && !cc.read),
  );

  return {
    ...baseItem,
    creatorId: docRow.creator_id,
    canWithdraw,
    canAddCc,
    canRemind,
    isUnreadCc,
    currentTaskId,
    ...(currentTaskStepKey ? { currentTaskStepKey } : {}),
    canApprove: Boolean(myPendingTask) && docRow.status !== "draft" && docRow.status !== "withdrawn",
    attachments: attachments.map((attachment) => ({
      id: attachment.id,
      fileName: attachment.file_name,
      contentType: attachment.content_type ?? "application/octet-stream",
      sizeBytes: typeof attachment.size_bytes === "number" ? attachment.size_bytes : 0,
    })),
    ...(templateKey ? { templateKey } : {}),
    ...(templateName ? { templateName } : {}),
    ...(templateFlowMode ? { templateFlowMode } : {}),
    ...(templateFields && templateFields.length > 0 ? { templateFields } : {}),
    ...(docRow.form_data && typeof docRow.form_data === "object" && Object.keys(docRow.form_data).length > 0
      ? { formData: docRow.form_data }
      : {}),
    ...(publishConfig ? { publishConfig } : {}),
    ...(workflowGraph ? { workflowGraph } : {}),
    ...(workflowNodes ? { workflowNodes } : {}),
    ...(returnableNodes && returnableNodes.length > 0 ? { returnableNodes } : {}),
    ...(ccRecipients ? { ccRecipients } : {}),
    history: tasks.map((task) => ({
      id: task.id,
      actor: profileName(task),
      action: task.decision ?? task.task_status,
      comment: task.comment ?? "",
      actedAt: formatDate(task.acted_at),
      ...(task.step_name ? { stepName: task.step_name } : {}),
    })),
  };
}

export function documentUrgencyLabel(urgency: DocumentUrgency) {
  return urgencyLabels[urgency] ?? urgencyLabels.normal;
}

const decisionLabels: Record<string, string> = {
  approved: "已通过",
  rejected: "已退回起草",
  returned: "已退回",
  transferred: "已转办",
  pending: "待审批",
  waiting: "排队中",
  withdrawn: "已撤回",
  cancelled: "已自动取消",
  skipped: "已跳过",
};

export function approvalDecisionLabel(decision: string) {
  return decisionLabels[decision] ?? decision;
}

export async function loadDocumentTemplateMap(
  client: DocumentQueryClient,
  documentIds: string[],
): Promise<Record<string, { key: string; name: string }>> {
  const uniqueIds = Array.from(new Set(documentIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return {};
  }

  try {
    const rows = await readRows<{
      id: string;
      document_templates?: { key?: string | null; name?: string | null } | { key?: string | null; name?: string | null }[] | null;
    }>(
      query(client.from("documents"))
        .select("id,document_templates(key,name)")
        .in("id", uniqueIds),
    );
    const map: Record<string, { key: string; name: string }> = {};
    for (const row of rows) {
      const tpl = Array.isArray(row.document_templates)
        ? row.document_templates[0]
        : row.document_templates;
      if (tpl?.key && tpl?.name) {
        map[row.id] = { key: tpl.key, name: tpl.name };
      }
    }
    return map;
  } catch {
    return {};
  }
}
