import { completeApprovalTask, returnToHistoryNode, startWorkflow } from "@/lib/bpm/engine";
import type {
  ApprovalTaskState,
  ApprovalTaskStatus,
  BpmApprovalMode,
  BpmNodeType,
  BpmWorkflowGraph,
  OrgDirectorySnapshot,
  WorkflowNodeRunState,
  WorkflowNodeRunStatus,
} from "@/lib/bpm/types";
import type { DocumentUrgency } from "@/lib/documents";

const MAX_CONFLICT_RETRIES = 3;

export type BpmRuntimeResult =
  | { ok: true; documentId: string }
  | { ok: false; error: string }
  | { fallbackLegacy: true };

type QueryBuilder = {
  select: (columns?: string) => QueryBuilder;
  eq: (column: string, value: string) => QueryBuilder;
  order: (column: string, options?: { ascending?: boolean }) => QueryBuilder;
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
} & PromiseLike<{ data: unknown; error: unknown }>;

export type BpmRuntimeClient = {
  from?: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

function query(client: BpmRuntimeClient, table: string): QueryBuilder {
  return client.from!(table) as QueryBuilder;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "数据库操作失败";
}

function documentIdFromRpc(data: unknown, fallbackId?: string) {
  if (Array.isArray(data)) {
    return documentIdFromRpc(data[0], fallbackId);
  }
  if (typeof data === "string") {
    return data;
  }
  if (typeof data === "object" && data && "saved_document_id" in data && typeof data.saved_document_id === "string") {
    return data.saved_document_id;
  }
  return fallbackId || "";
}

function isWorkflowGraph(value: unknown): value is BpmWorkflowGraph {
  return (
    typeof value === "object" &&
    value !== null &&
    "nodes" in value &&
    "edges" in value &&
    Array.isArray((value as BpmWorkflowGraph).nodes) &&
    Array.isArray((value as BpmWorkflowGraph).edges)
  );
}

function normalizeDirectory(raw: unknown): OrgDirectorySnapshot {
  const data = (raw && typeof raw === "object" ? raw : {}) as Partial<OrgDirectorySnapshot>;
  return {
    departments: Array.isArray(data.departments) ? data.departments : [],
    positions: Array.isArray(data.positions) ? data.positions : [],
    profiles: Array.isArray(data.profiles) ? data.profiles : [],
    roles: Array.isArray(data.roles) ? data.roles : [],
  };
}

async function fetchOrgDirectory(client: BpmRuntimeClient): Promise<OrgDirectorySnapshot> {
  const result = await client.rpc?.("get_org_directory");
  if (!result || result.error) {
    throw new Error(errorMessage(result?.error ?? "无法读取组织目录"));
  }
  return normalizeDirectory(result.data);
}

type DocumentStartRow = {
  id: string;
  template_id: string;
  title: string;
  urgency: DocumentUrgency;
  status: string;
  creator_id: string;
  form_data?: Record<string, unknown> | null;
  custom_workflow_graph?: unknown;
  document_templates?:
    | { version?: number | null; workflow_graph?: unknown }
    | { version?: number | null; workflow_graph?: unknown }[]
    | null;
};

type TaskLookupRow = {
  id: string;
  document_id: string;
  node_run_id: string | null;
};

type DocumentInstanceRow = {
  id: string;
  title: string;
  urgency: DocumentUrgency;
  status: string;
  creator_id: string;
  form_data?: Record<string, unknown> | null;
  active_instance_id: string | null;
};

type InstanceRow = {
  id: string;
  graph_snapshot: unknown;
  status: string;
};

type NodeRunRow = {
  id: string;
  node_id: string;
  node_type: BpmNodeType;
  node_name: string;
  approval_mode: BpmApprovalMode | null;
  status: WorkflowNodeRunStatus;
  metadata?: Record<string, unknown> | null;
};

type TaskStateRow = {
  id: string;
  node_run_id: string | null;
  assignee_id: string;
  step_key: string;
  step_name: string | null;
  sequence_no: number | null;
  task_status: ApprovalTaskStatus;
  decision: string | null;
  comment: string | null;
};

export async function startBpmWorkflowForDocument(
  client: BpmRuntimeClient,
  actorProfileId: string,
  documentId: string,
): Promise<BpmRuntimeResult> {
  if (!client.from || !client.rpc) {
    return { fallbackLegacy: true };
  }

  const docRes = await query(client, "documents")
    .select("id,template_id,title,urgency,status,creator_id,form_data,custom_workflow_graph,document_templates(version,workflow_graph)")
    .eq("id", documentId)
    .maybeSingle();

  if (docRes.error) {
    return { ok: false, error: errorMessage(docRes.error) };
  }

  const doc = docRes.data as DocumentStartRow | null;
  if (!doc) {
    return { ok: false, error: "只能提交本人草稿或已撤回公文" };
  }

  const template = Array.isArray(doc.document_templates)
    ? doc.document_templates[0]
    : doc.document_templates;

  const effectiveGraph = isWorkflowGraph(doc.custom_workflow_graph)
    ? doc.custom_workflow_graph
    : isWorkflowGraph(template?.workflow_graph)
      ? template.workflow_graph
      : null;

  if (!effectiveGraph) {
    return { fallbackLegacy: true };
  }

  try {
    const directory = await fetchOrgDirectory(client);
    const plan = startWorkflow({
      graph: effectiveGraph,
      context: {
        documentId: doc.id,
        title: doc.title,
        urgency: doc.urgency ?? "normal",
        creatorId: doc.creator_id,
        formData: doc.form_data && typeof doc.form_data === "object" ? doc.form_data : {},
        directory,
      },
    });

    const rpcRes = await client.rpc("bpm_start_instance", {
      actor_profile_id: actorProfileId,
      target_document_id: doc.id,
      template_version: template?.version ?? 1,
      graph_snapshot: effectiveGraph,
      transition_payload: plan,
    });

    if (rpcRes.error) {
      return { ok: false, error: errorMessage(rpcRes.error) };
    }

    const savedId = documentIdFromRpc(rpcRes.data, doc.id);
    return savedId ? { ok: true, documentId: savedId } : { ok: false, error: "提交流程失败" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function approveBpmTask(
  client: BpmRuntimeClient,
  actorProfileId: string,
  taskId: string,
  comment?: string,
): Promise<BpmRuntimeResult> {
  if (!client.from || !client.rpc) {
    return { fallbackLegacy: true };
  }

  const taskLookup = await query(client, "approval_tasks")
    .select("id,document_id,node_run_id")
    .eq("id", taskId)
    .maybeSingle();

  if (taskLookup.error) {
    return { ok: false, error: errorMessage(taskLookup.error) };
  }

  const taskMeta = taskLookup.data as TaskLookupRow | null;
  if (!taskMeta) {
    return { ok: false, error: "只能处理分配给当前用户的待办任务" };
  }

  // 存量第 1 批任务无 node_run_id，直接回退旧 RPC
  if (!taskMeta.node_run_id) {
    return { fallbackLegacy: true };
  }

  for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt += 1) {
    const docRes = await query(client, "documents")
      .select("id,title,urgency,status,creator_id,form_data,active_instance_id")
      .eq("id", taskMeta.document_id)
      .maybeSingle();

    if (docRes.error) {
      return { ok: false, error: errorMessage(docRes.error) };
    }
    const doc = docRes.data as DocumentInstanceRow | null;
    if (!doc || !doc.active_instance_id) {
      return { fallbackLegacy: true };
    }

    const [instanceRes, nodeRunsRes, tasksRes] = await Promise.all([
      query(client, "workflow_instances")
        .select("id,graph_snapshot,status")
        .eq("id", doc.active_instance_id)
        .maybeSingle(),
      query(client, "workflow_node_runs")
        .select("id,node_id,node_type,node_name,approval_mode,status,metadata")
        .eq("instance_id", doc.active_instance_id)
        .order("entered_at", { ascending: true }),
      query(client, "approval_tasks")
        .select("id,node_run_id,assignee_id,step_key,step_name,sequence_no,task_status,decision,comment")
        .eq("document_id", doc.id)
        .order("created_at", { ascending: true }),
    ]);

    if (instanceRes.error || nodeRunsRes.error || tasksRes.error) {
      return {
        ok: false,
        error: errorMessage(instanceRes.error ?? nodeRunsRes.error ?? tasksRes.error),
      };
    }

    const instance = instanceRes.data as InstanceRow | null;
    if (!instance || !isWorkflowGraph(instance.graph_snapshot)) {
      return { ok: false, error: "流程实例图定义缺失" };
    }

    const nodeRuns: WorkflowNodeRunState[] = ((nodeRunsRes.data as NodeRunRow[] | null) ?? []).map((nr) => ({
      id: nr.id,
      nodeId: nr.node_id,
      nodeType: nr.node_type,
      nodeName: nr.node_name,
      approvalMode: nr.approval_mode,
      status: nr.status,
      metadata: nr.metadata && typeof nr.metadata === "object" ? nr.metadata : {},
    }));

    const instanceNodeRunIds = new Set(nodeRuns.map((nr) => nr.id));
    const tasks: ApprovalTaskState[] = ((tasksRes.data as TaskStateRow[] | null) ?? [])
      .filter((t) => t.node_run_id && instanceNodeRunIds.has(t.node_run_id))
      .map((t) => ({
        id: t.id,
        nodeRunId: t.node_run_id,
        assigneeId: t.assignee_id,
        stepKey: t.step_key,
        stepName: t.step_name,
        sequenceNo: t.sequence_no ?? 1,
        taskStatus: t.task_status,
        decision: t.decision,
        comment: t.comment,
      }));

    const expectedOpenTaskIds = tasks
      .filter((t) => t.taskStatus === "pending" || t.taskStatus === "waiting")
      .map((t) => t.id)
      .sort();

    try {
      const directory = await fetchOrgDirectory(client);
      const plan = completeApprovalTask({
        instanceId: instance.id,
        graph: instance.graph_snapshot,
        context: {
          documentId: doc.id,
          title: doc.title,
          urgency: doc.urgency ?? "normal",
          creatorId: doc.creator_id,
          formData: doc.form_data && typeof doc.form_data === "object" ? doc.form_data : {},
          directory,
        },
        nodeRuns,
        tasks,
        actorProfileId,
        taskId,
        comment,
      });

      const rpcRes = await client.rpc("bpm_advance_task", {
        actor_profile_id: actorProfileId,
        target_task_id: taskId,
        expected_open_task_ids: expectedOpenTaskIds,
        transition_payload: plan,
      });

      if (rpcRes.error) {
        const msg = errorMessage(rpcRes.error);
        if (msg.includes("BPM_CONFLICT_RETRY") && attempt < MAX_CONFLICT_RETRIES - 1) {
          continue;
        }
        return {
          ok: false,
          error: msg.includes("BPM_CONFLICT_RETRY") ? "流程状态刚刚发生并发更新，请刷新后重试" : msg,
        };
      }

      const savedId = documentIdFromRpc(rpcRes.data, doc.id);
      return savedId ? { ok: true, documentId: savedId } : { ok: false, error: "审批推进失败" };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  return { ok: false, error: "流程并发更新冲突，请刷新后重试" };
}

export async function rejectBpmTaskToDraft(
  client: BpmRuntimeClient,
  actorProfileId: string,
  taskId: string,
  comment: string,
): Promise<BpmRuntimeResult> {
  if (!client.from || !client.rpc) {
    return { fallbackLegacy: true };
  }

  const taskLookup = await query(client, "approval_tasks")
    .select("id,document_id,node_run_id")
    .eq("id", taskId)
    .maybeSingle();

  if (taskLookup.error) {
    return { ok: false, error: errorMessage(taskLookup.error) };
  }

  const taskMeta = taskLookup.data as TaskLookupRow | null;
  if (!taskMeta || !taskMeta.node_run_id) {
    return { fallbackLegacy: true };
  }

  const rpcRes = await client.rpc("bpm_reject_task_to_draft", {
    actor_profile_id: actorProfileId,
    target_task_id: taskId,
    comment,
    target_node_id: "start",
  });

  if (rpcRes.error) {
    return { ok: false, error: errorMessage(rpcRes.error) };
  }

  const savedId = documentIdFromRpc(rpcRes.data, taskMeta.document_id);
  return savedId ? { ok: true, documentId: savedId } : { ok: false, error: "退回起草节点失败" };
}

export async function withdrawBpmDocument(
  client: BpmRuntimeClient,
  actorProfileId: string,
  documentId: string,
): Promise<BpmRuntimeResult> {
  if (!client.from || !client.rpc) {
    return { fallbackLegacy: true };
  }

  const docRes = await query(client, "documents")
    .select("id,active_instance_id")
    .eq("id", documentId)
    .maybeSingle();

  if (docRes.error) {
    return { ok: false, error: errorMessage(docRes.error) };
  }

  const doc = docRes.data as { id: string; active_instance_id: string | null } | null;
  if (!doc || !doc.active_instance_id) {
    return { fallbackLegacy: true };
  }

  const rpcRes = await client.rpc("bpm_withdraw_document", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
  });

  if (rpcRes.error) {
    return { ok: false, error: errorMessage(rpcRes.error) };
  }

  const savedId = documentIdFromRpc(rpcRes.data, documentId);
  return savedId ? { ok: true, documentId: savedId } : { ok: false, error: "撤回公文失败" };
}

export async function transferBpmTask(
  client: BpmRuntimeClient,
  actorProfileId: string,
  taskId: string,
  newAssigneeId: string,
  comment?: string,
): Promise<{ ok: true; documentId: string } | { ok: false; error: string }> {
  if (!client.rpc) {
    return { ok: false, error: "数据库操作失败" };
  }

  const rpcRes = await client.rpc("bpm_transfer_task", {
    actor_profile_id: actorProfileId,
    target_task_id: taskId,
    new_assignee_id: newAssigneeId,
    comment: comment?.trim() || null,
  });

  if (rpcRes.error) {
    return { ok: false, error: errorMessage(rpcRes.error) };
  }

  const savedId = documentIdFromRpc(rpcRes.data);
  return savedId ? { ok: true, documentId: savedId } : { ok: false, error: "转办任务失败" };
}

export async function returnBpmTaskToNode(
  client: BpmRuntimeClient,
  actorProfileId: string,
  taskId: string,
  targetNodeId: string,
  comment: string,
): Promise<BpmRuntimeResult> {
  const normalizedTarget = targetNodeId.trim();
  const normalizedComment = comment.trim();
  if (!normalizedComment) {
    return { ok: false, error: "退回意见不能为空" };
  }
  if (!normalizedTarget || normalizedTarget === "start") {
    return rejectBpmTaskToDraft(client, actorProfileId, taskId, normalizedComment);
  }
  if (!client.from || !client.rpc) {
    return { ok: false, error: "当前单据不支持退回至指定历史节点" };
  }

  const taskLookup = await query(client, "approval_tasks")
    .select("id,document_id,node_run_id")
    .eq("id", taskId)
    .maybeSingle();

  if (taskLookup.error) {
    return { ok: false, error: errorMessage(taskLookup.error) };
  }

  const taskMeta = taskLookup.data as TaskLookupRow | null;
  if (!taskMeta || !taskMeta.node_run_id) {
    return { ok: false, error: "存量旧审批任务仅支持退回起草节点" };
  }

  const docRes = await query(client, "documents")
    .select("id,title,urgency,status,creator_id,form_data,active_instance_id")
    .eq("id", taskMeta.document_id)
    .maybeSingle();

  if (docRes.error) {
    return { ok: false, error: errorMessage(docRes.error) };
  }
  const doc = docRes.data as DocumentInstanceRow | null;
  if (!doc || !doc.active_instance_id) {
    return { ok: false, error: "流程实例不存在或已结束" };
  }

  const [instanceRes, nodeRunsRes] = await Promise.all([
    query(client, "workflow_instances")
      .select("id,graph_snapshot,status")
      .eq("id", doc.active_instance_id)
      .maybeSingle(),
    query(client, "workflow_node_runs")
      .select("id,node_id,node_type,node_name,approval_mode,status,metadata")
      .eq("instance_id", doc.active_instance_id)
      .order("entered_at", { ascending: true }),
  ]);

  if (instanceRes.error || nodeRunsRes.error) {
    return { ok: false, error: errorMessage(instanceRes.error ?? nodeRunsRes.error) };
  }

  const instance = instanceRes.data as InstanceRow | null;
  if (!instance || !isWorkflowGraph(instance.graph_snapshot)) {
    return { ok: false, error: "流程实例图定义缺失" };
  }

  const nodeRuns: WorkflowNodeRunState[] = ((nodeRunsRes.data as NodeRunRow[] | null) ?? []).map((nr) => ({
    id: nr.id,
    nodeId: nr.node_id,
    nodeType: nr.node_type,
    nodeName: nr.node_name,
    approvalMode: nr.approval_mode,
    status: nr.status,
    metadata: nr.metadata && typeof nr.metadata === "object" ? nr.metadata : {},
  }));

  try {
    const directory = await fetchOrgDirectory(client);
    const plan = returnToHistoryNode({
      instanceId: instance.id,
      graph: instance.graph_snapshot,
      context: {
        documentId: doc.id,
        title: doc.title,
        urgency: doc.urgency ?? "normal",
        creatorId: doc.creator_id,
        formData: doc.form_data && typeof doc.form_data === "object" ? doc.form_data : {},
        directory,
      },
      nodeRuns,
      actorProfileId,
      taskId,
      targetNodeId: normalizedTarget,
      comment: normalizedComment,
    });

    const rpcRes = await client.rpc("bpm_return_task_to_node", {
      actor_profile_id: actorProfileId,
      target_task_id: taskId,
      target_node_id: normalizedTarget,
      comment: normalizedComment,
      transition_payload: plan,
    });

    if (rpcRes.error) {
      return { ok: false, error: errorMessage(rpcRes.error) };
    }

    const savedId = documentIdFromRpc(rpcRes.data, doc.id);
    return savedId ? { ok: true, documentId: savedId } : { ok: false, error: "退回指定历史节点失败" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
