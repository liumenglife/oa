import type { DocumentStatus } from "@/lib/approval";

function defaultGenerateId(): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
import { selectConditionOutgoingEdge } from "@/lib/bpm/condition-evaluator";
import { resolveAssignees } from "@/lib/bpm/org-resolver";
import type {
  ApprovalTaskState,
  BpmApprovalMode,
  BpmAuditLogCommand,
  BpmEvaluationContext,
  BpmGraphEdge,
  BpmGraphNode,
  BpmInsertCcRecipient,
  BpmInsertNodeRun,
  BpmInsertTask,
  BpmNotificationCommand,
  BpmTransitionPlan,
  BpmUpdateNodeRun,
  BpmUpdateTask,
  BpmWorkflowGraph,
  WorkflowNodeRunState,
} from "@/lib/bpm/types";

const MAX_AUTO_ADVANCE_STEPS = 64;

export type IdGenerator = () => string;

export type StartWorkflowInput = {
  graph: BpmWorkflowGraph;
  context: BpmEvaluationContext;
  generateId?: IdGenerator;
};

export type CompleteApprovalTaskInput = {
  instanceId: string;
  graph: BpmWorkflowGraph;
  context: BpmEvaluationContext;
  nodeRuns: WorkflowNodeRunState[];
  tasks: ApprovalTaskState[];
  actorProfileId: string;
  taskId: string;
  comment?: string;
  generateId?: IdGenerator;
};

export type PreviewRouteStep = {
  nodeId: string;
  nodeType: BpmGraphNode["type"];
  nodeName: string;
  approvalMode?: BpmApprovalMode;
  assigneeIds: string[];
  assigneeNames: string[];
  skipped?: boolean;
  note?: string;
};

export function buildDefaultGeneralDocumentGraph(): BpmWorkflowGraph {
  return {
    version: 1,
    nodes: [
      {
        id: "start",
        type: "start",
        name: "发起起草",
        position: { x: 60, y: 140 },
      },
      {
        id: "department_review",
        type: "approval",
        name: "部门主管审批",
        position: { x: 300, y: 140 },
        approvalMode: "serial",
        assigneeRule: {
          type: "current_department_leader",
        },
        emptyAssigneeStrategy: "error",
        allowSelfApprove: false,
      },
      {
        id: "final_review",
        type: "approval",
        name: "行政/管理员终审",
        position: { x: 580, y: 140 },
        approvalMode: "serial",
        assigneeRule: {
          type: "role_line",
          roleKey: "admin",
          selectionMode: "first",
        },
        emptyAssigneeStrategy: "error",
        allowSelfApprove: false,
      },
      {
        id: "end",
        type: "end",
        name: "流程结束",
        position: { x: 860, y: 140 },
      },
    ],
    edges: [
      { id: "e_start_dept", source: "start", target: "department_review" },
      { id: "e_dept_final", source: "department_review", target: "final_review" },
      { id: "e_final_end", source: "final_review", target: "end" },
    ],
  };
}

export function validateWorkflowGraph(graph: BpmWorkflowGraph): { ok: true } | { ok: false; error: string } {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return { ok: false, error: "流程定义格式无效" };
  }

  const nodeIds = new Set<string>();
  const startNodes: BpmGraphNode[] = [];
  const endNodes: BpmGraphNode[] = [];

  for (const node of graph.nodes) {
    if (!node.id || nodeIds.has(node.id)) {
      return { ok: false, error: `流程节点标识重复或为空：${node.id || "(空)"}` };
    }
    nodeIds.add(node.id);
    if (node.type === "start") {
      startNodes.push(node);
    }
    if (node.type === "end") {
      endNodes.push(node);
    }
  }

  if (startNodes.length !== 1) {
    return { ok: false, error: "流程必须包含且仅包含一个开始节点" };
  }
  if (endNodes.length === 0) {
    return { ok: false, error: "流程至少需要包含一个结束节点" };
  }

  for (const edge of graph.edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      return { ok: false, error: `连线「${edge.id}」引用了不存在的节点` };
    }
    if (edge.source === edge.target) {
      return { ok: false, error: `节点「${edge.source}」不能连向自身` };
    }
  }

  return { ok: true };
}

function indexGraph(graph: BpmWorkflowGraph) {
  const nodesById = new Map<string, BpmGraphNode>();
  const outgoingBySource = new Map<string, BpmGraphEdge[]>();
  const incomingByTarget = new Map<string, BpmGraphEdge[]>();

  for (const node of graph.nodes) {
    nodesById.set(node.id, node);
    outgoingBySource.set(node.id, []);
    incomingByTarget.set(node.id, []);
  }

  for (const edge of graph.edges) {
    outgoingBySource.get(edge.source)?.push(edge);
    incomingByTarget.get(edge.target)?.push(edge);
  }

  return { nodesById, outgoingBySource, incomingByTarget };
}

type WorkingState = {
  nodeRuns: WorkflowNodeRunState[];
  tasks: ApprovalTaskState[];
  insertNodeRuns: BpmInsertNodeRun[];
  updateNodeRuns: Map<string, BpmUpdateNodeRun>;
  insertTasks: BpmInsertTask[];
  updateTasks: Map<string, BpmUpdateTask>;
  insertCcRecipients: BpmInsertCcRecipient[];
  notifications: BpmNotificationCommand[];
  auditLogs: BpmAuditLogCommand[];
  reachedEnd: boolean;
};

function recordNodeRunUpdate(state: WorkingState, id: string, patch: Omit<BpmUpdateNodeRun, "id">) {
  const existingRun = state.nodeRuns.find((nr) => nr.id === id);
  if (existingRun) {
    if (patch.status) {
      existingRun.status = patch.status;
    }
    if (patch.metadata) {
      existingRun.metadata = patch.metadata;
    }
  }

  // 如果是本轮新建的 nodeRun，直接原地更新 insertNodeRuns，避免多余 update
  const newlyInserted = state.insertNodeRuns.find((nr) => nr.id === id);
  if (newlyInserted) {
    if (patch.status) {
      newlyInserted.status = patch.status;
    }
    if (patch.metadata) {
      newlyInserted.metadata = patch.metadata;
    }
    return;
  }

  const prev = state.updateNodeRuns.get(id) ?? { id };
  state.updateNodeRuns.set(id, {
    ...prev,
    ...patch,
  });
}

function recordTaskUpdate(state: WorkingState, id: string, patch: Omit<BpmUpdateTask, "id">) {
  const existingTask = state.tasks.find((t) => t.id === id);
  if (existingTask) {
    if (patch.taskStatus) {
      existingTask.taskStatus = patch.taskStatus;
    }
    if ("decision" in patch) {
      existingTask.decision = patch.decision ?? null;
    }
    if ("comment" in patch) {
      existingTask.comment = patch.comment ?? null;
    }
  }

  const prev = state.updateTasks.get(id) ?? { id };
  state.updateTasks.set(id, {
    ...prev,
    ...patch,
  });
}

function addNodeRun(state: WorkingState, entry: BpmInsertNodeRun) {
  state.insertNodeRuns.push(entry);
  state.nodeRuns.push({
    id: entry.id,
    nodeId: entry.nodeId,
    nodeType: entry.nodeType,
    nodeName: entry.nodeName,
    approvalMode: entry.approvalMode ?? null,
    status: entry.status,
    metadata: entry.metadata ?? {},
  });
}

function addTask(state: WorkingState, entry: BpmInsertTask) {
  state.insertTasks.push(entry);
  state.tasks.push({
    id: entry.id,
    nodeRunId: entry.nodeRunId,
    assigneeId: entry.assigneeId,
    stepKey: entry.stepKey,
    stepName: entry.stepName,
    sequenceNo: entry.sequenceNo,
    taskStatus: entry.taskStatus,
    decision: null,
    comment: null,
  });
}

function buildPendingNotificationTitle(node: BpmGraphNode): string {
  if (node.id === "department_review") {
    return "部门主管审批待办";
  }
  if (node.id === "final_review") {
    return "行政终审待办";
  }
  return `${node.name}待办`;
}

function buildPendingNotificationBody(node: BpmGraphNode, documentTitle: string): string {
  if (node.id === "final_review") {
    return `${documentTitle} 需要终审。`;
  }
  return `${documentTitle} 需要处理。`;
}

function advanceQueue(
  graph: BpmWorkflowGraph,
  context: BpmEvaluationContext,
  state: WorkingState,
  initialQueue: Array<{ nodeId: string; arrivedFromNodeId: string | null }>,
  generateId: IdGenerator,
) {
  const { nodesById, outgoingBySource, incomingByTarget } = indexGraph(graph);
  const queue = [...initialQueue];
  let steps = 0;

  while (queue.length > 0) {
    steps += 1;
    if (steps > MAX_AUTO_ADVANCE_STEPS) {
      throw new Error("流程存在循环或自动推进步数超限，请检查流程图连线");
    }

    const current = queue.shift()!;
    const node = nodesById.get(current.nodeId);
    if (!node) {
      throw new Error(`找不到流程节点：${current.nodeId}`);
    }

    const outgoingEdges = outgoingBySource.get(node.id) ?? [];

    switch (node.type) {
      case "start": {
        addNodeRun(state, {
          id: generateId(),
          nodeId: node.id,
          nodeType: "start",
          nodeName: node.name,
          status: "completed",
          metadata: { actorId: context.creatorId },
        });
        for (const edge of outgoingEdges) {
          queue.push({ nodeId: edge.target, arrivedFromNodeId: node.id });
        }
        break;
      }

      case "approval": {
        const approvalMode: BpmApprovalMode = node.approvalMode ?? "serial";
        const resolved = resolveAssignees({
          rule: node.assigneeRule,
          creatorId: context.creatorId,
          directory: context.directory,
          allowSelf: Boolean(node.allowSelfApprove),
          emptyStrategy: node.emptyAssigneeStrategy ?? "error",
          nodeName: node.name,
        });

        if (resolved.skipped) {
          addNodeRun(state, {
            id: generateId(),
            nodeId: node.id,
            nodeType: "approval",
            nodeName: node.name,
            approvalMode,
            status: "completed",
            metadata: {
              skipped: true,
              reason: resolved.reason ?? "未匹配到处理人，已自动跳过",
            },
          });
          state.auditLogs.push({
            action: "workflow.node_skipped",
            details: {
              nodeId: node.id,
              nodeName: node.name,
              reason: resolved.reason ?? "",
            },
          });
          for (const edge of outgoingEdges) {
            queue.push({ nodeId: edge.target, arrivedFromNodeId: node.id });
          }
          break;
        }

        const nodeRunId = generateId();
        addNodeRun(state, {
          id: nodeRunId,
          nodeId: node.id,
          nodeType: "approval",
          nodeName: node.name,
          approvalMode,
          status: "active",
          metadata: {
            assigneeIds: resolved.assigneeIds,
            fallbackUsed: resolved.fallbackUsed,
            ...(resolved.reason ? { reason: resolved.reason } : {}),
          },
        });

        const notifTitle = buildPendingNotificationTitle(node);
        const notifBody = buildPendingNotificationBody(node, context.title);

        resolved.assigneeIds.forEach((assigneeId, idx) => {
          const taskId = generateId();
          const taskStatus: "pending" | "waiting" =
            approvalMode === "serial" && idx > 0 ? "waiting" : "pending";

          addTask(state, {
            id: taskId,
            nodeRunId,
            assigneeId,
            stepKey: node.id,
            stepName: node.name,
            sequenceNo: idx + 1,
            taskStatus,
          });

          if (taskStatus === "pending") {
            state.notifications.push({
              recipientId: assigneeId,
              approvalTaskId: taskId,
              title: notifTitle,
              body: notifBody,
            });
          }
        });
        break;
      }

      case "cc": {
        const resolved = resolveAssignees({
          rule: node.assigneeRule,
          creatorId: context.creatorId,
          directory: context.directory,
          allowSelf: true,
          emptyStrategy: "auto_skip",
          nodeName: node.name,
        });

        const nodeRunId = generateId();
        addNodeRun(state, {
          id: nodeRunId,
          nodeId: node.id,
          nodeType: "cc",
          nodeName: node.name,
          status: "completed",
          metadata: {
            recipientIds: resolved.assigneeIds,
          },
        });

        for (const recipientId of resolved.assigneeIds) {
          state.insertCcRecipients.push({
            nodeRunId,
            recipientId,
            source: "workflow",
          });
          state.notifications.push({
            recipientId,
            approvalTaskId: null,
            title: "公文抄送通知",
            body: `${context.title} 已抄送给您，可前往查看详情。`,
          });
        }

        if (resolved.assigneeIds.length > 0) {
          state.auditLogs.push({
            action: "workflow.cc_sent",
            details: {
              nodeId: node.id,
              nodeName: node.name,
              recipientIds: resolved.assigneeIds,
            },
          });
        }

        for (const edge of outgoingEdges) {
          queue.push({ nodeId: edge.target, arrivedFromNodeId: node.id });
        }
        break;
      }

      case "condition": {
        const matchedEdge = selectConditionOutgoingEdge(outgoingEdges, context);
        if (!matchedEdge) {
          throw new Error(`条件分支节点「${node.name}」未匹配到任何有效出口分支`);
        }

        addNodeRun(state, {
          id: generateId(),
          nodeId: node.id,
          nodeType: "condition",
          nodeName: node.name,
          status: "completed",
          metadata: {
            matchedEdgeId: matchedEdge.id,
            matchedEdgeLabel: matchedEdge.label ?? (matchedEdge.isDefault ? "默认分支" : ""),
            targetNodeId: matchedEdge.target,
          },
        });

        queue.push({ nodeId: matchedEdge.target, arrivedFromNodeId: node.id });
        break;
      }

      case "parallel_split": {
        if (outgoingEdges.length === 0) {
          throw new Error(`并行分支节点「${node.name}」未配置任何输出分支`);
        }

        addNodeRun(state, {
          id: generateId(),
          nodeId: node.id,
          nodeType: "parallel_split",
          nodeName: node.name,
          status: "completed",
          metadata: {
            branchTargetNodeIds: outgoingEdges.map((edge) => edge.target),
          },
        });

        for (const edge of outgoingEdges) {
          queue.push({ nodeId: edge.target, arrivedFromNodeId: node.id });
        }
        break;
      }

      case "parallel_join": {
        const incomingEdges = incomingByTarget.get(node.id) ?? [];
        const requiredSources = Array.from(new Set(incomingEdges.map((edge) => edge.source)));

        let activeJoinRun = state.nodeRuns.find(
          (nr) => nr.nodeId === node.id && nr.status === "active",
        );

        const prevArrived = Array.isArray(activeJoinRun?.metadata?.arrivedFromNodeIds)
          ? (activeJoinRun!.metadata.arrivedFromNodeIds as string[])
          : [];
        const nextArrived = Array.from(
          new Set(
            current.arrivedFromNodeId
              ? [...prevArrived, current.arrivedFromNodeId]
              : prevArrived,
          ),
        );

        const allArrived =
          requiredSources.length === 0 ||
          requiredSources.every((sourceId) => nextArrived.includes(sourceId));

        if (!activeJoinRun) {
          const joinId = generateId();
          addNodeRun(state, {
            id: joinId,
            nodeId: node.id,
            nodeType: "parallel_join",
            nodeName: node.name,
            status: allArrived ? "completed" : "active",
            metadata: {
              requiredFromNodeIds: requiredSources,
              arrivedFromNodeIds: nextArrived,
            },
          });
          activeJoinRun = state.nodeRuns.find((nr) => nr.id === joinId);
        } else {
          recordNodeRunUpdate(state, activeJoinRun.id, {
            status: allArrived ? "completed" : "active",
            metadata: {
              requiredFromNodeIds: requiredSources,
              arrivedFromNodeIds: nextArrived,
            },
          });
        }

        if (allArrived) {
          for (const edge of outgoingEdges) {
            queue.push({ nodeId: edge.target, arrivedFromNodeId: node.id });
          }
        }
        break;
      }

      case "end": {
        state.reachedEnd = true;
        addNodeRun(state, {
          id: generateId(),
          nodeId: node.id,
          nodeType: "end",
          nodeName: node.name,
          status: "completed",
          metadata: {},
        });
        break;
      }
    }
  }
}

function deriveOutcome(state: WorkingState, context: BpmEvaluationContext): {
  instanceStatus: "running" | "completed";
  documentStatus: DocumentStatus;
  currentStep: string;
  currentTaskId: string | null;
} {
  const activeApprovalRuns = state.nodeRuns.filter(
    (nr) => nr.status === "active" && nr.nodeType === "approval",
  );
  const activeJoinRuns = state.nodeRuns.filter(
    (nr) => nr.status === "active" && nr.nodeType === "parallel_join",
  );
  const pendingTasks = state.tasks.filter((task) => task.taskStatus === "pending");

  if (activeApprovalRuns.length === 0 && activeJoinRuns.length === 0) {
    state.notifications.push({
      recipientId: context.creatorId,
      approvalTaskId: null,
      title: "公文已通过",
      body: `${context.title} 已终审通过。`,
    });
    return {
      instanceStatus: "completed",
      documentStatus: "approved",
      currentStep: "已完成",
      currentTaskId: null,
    };
  }

  let documentStatus: DocumentStatus = "in_review";
  if (activeApprovalRuns.length === 1) {
    const singleNodeId = activeApprovalRuns[0].nodeId;
    if (singleNodeId === "department_review") {
      documentStatus = "in_department_review";
    } else if (singleNodeId === "final_review") {
      documentStatus = "in_final_review";
    }
  }

  const activeNames = Array.from(new Set(activeApprovalRuns.map((nr) => nr.nodeName)));
  const currentStep = activeNames.length > 0 ? activeNames.join("、") : "流程流转中";
  const currentTaskId = pendingTasks[0]?.id ?? null;

  return {
    instanceStatus: "running",
    documentStatus,
    currentStep,
    currentTaskId,
  };
}

export function startWorkflow(input: StartWorkflowInput): BpmTransitionPlan {
  const { graph, context, generateId = defaultGenerateId } = input;
  const validation = validateWorkflowGraph(graph);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const startNode = graph.nodes.find((node) => node.type === "start")!;
  const instanceId = generateId();

  const state: WorkingState = {
    nodeRuns: [],
    tasks: [],
    insertNodeRuns: [],
    updateNodeRuns: new Map(),
    insertTasks: [],
    updateTasks: new Map(),
    insertCcRecipients: [],
    notifications: [],
    auditLogs: [],
    reachedEnd: false,
  };

  advanceQueue(graph, context, state, [{ nodeId: startNode.id, arrivedFromNodeId: null }], generateId);

  const outcome = deriveOutcome(state, context);
  state.auditLogs.unshift({
    action: "document.submitted",
    details: {
      instanceId,
      taskIds: state.insertTasks.filter((t) => t.taskStatus === "pending").map((t) => t.id),
      currentStep: outcome.currentStep,
    },
  });

  return {
    instanceId,
    instanceStatus: outcome.instanceStatus,
    documentStatus: outcome.documentStatus,
    currentStep: outcome.currentStep,
    currentTaskId: outcome.currentTaskId,
    insertNodeRuns: state.insertNodeRuns,
    updateNodeRuns: Array.from(state.updateNodeRuns.values()),
    insertTasks: state.insertTasks,
    updateTasks: Array.from(state.updateTasks.values()),
    insertCcRecipients: state.insertCcRecipients,
    notifications: state.notifications,
    auditLogs: state.auditLogs,
  };
}

export function completeApprovalTask(input: CompleteApprovalTaskInput): BpmTransitionPlan {
  const {
    instanceId,
    graph,
    context,
    actorProfileId,
    taskId,
    comment = "",
    generateId = defaultGenerateId,
  } = input;

  const { nodesById, outgoingBySource } = indexGraph(graph);
  const state: WorkingState = {
    nodeRuns: input.nodeRuns.map((nr) => ({ ...nr, metadata: { ...nr.metadata } })),
    tasks: input.tasks.map((t) => ({ ...t })),
    insertNodeRuns: [],
    updateNodeRuns: new Map(),
    insertTasks: [],
    updateTasks: new Map(),
    insertCcRecipients: [],
    notifications: [],
    auditLogs: [],
    reachedEnd: false,
  };

  const targetTask = state.tasks.find((t) => t.id === taskId);
  if (!targetTask || targetTask.assigneeId !== actorProfileId || targetTask.taskStatus !== "pending") {
    throw new Error("只能处理分配给当前用户的待办任务");
  }

  const nodeRun = state.nodeRuns.find((nr) => nr.id === targetTask.nodeRunId);
  if (!nodeRun || nodeRun.status !== "active") {
    throw new Error("当前审批节点已结束或状态已变化");
  }

  const graphNode = nodesById.get(nodeRun.nodeId);
  if (!graphNode || graphNode.type !== "approval") {
    throw new Error("不支持的审批节点");
  }

  if (context.creatorId === actorProfileId && !graphNode.allowSelfApprove) {
    throw new Error("发起人不能审批自己的公文");
  }

  const normalizedComment = comment.trim();
  recordTaskUpdate(state, targetTask.id, {
    taskStatus: "approved",
    decision: "approved",
    comment: normalizedComment,
    markActed: true,
  });

  const approvalMode: BpmApprovalMode = nodeRun.approvalMode ?? graphNode.approvalMode ?? "serial";
  const siblingTasks = state.tasks
    .filter((t) => t.nodeRunId === nodeRun.id && t.id !== targetTask.id)
    .sort((a, b) => a.sequenceNo - b.sequenceNo);

  let nodeCompleted = false;

  if (approvalMode === "serial") {
    const nextWaiting = siblingTasks.find((t) => t.taskStatus === "waiting");
    if (nextWaiting) {
      recordTaskUpdate(state, nextWaiting.id, {
        taskStatus: "pending",
      });
      state.notifications.push({
        recipientId: nextWaiting.assigneeId,
        approvalTaskId: nextWaiting.id,
        title: buildPendingNotificationTitle(graphNode),
        body: buildPendingNotificationBody(graphNode, context.title),
      });
    } else {
      nodeCompleted = true;
    }
  } else if (approvalMode === "parallel") {
    // 蓝凌标准「并行」：任一人通过即完成，其余未处理待办自动取消
    for (const sibling of siblingTasks) {
      if (sibling.taskStatus === "pending" || sibling.taskStatus === "waiting") {
        recordTaskUpdate(state, sibling.id, {
          taskStatus: "cancelled",
          decision: "cancelled",
          comment: "并行审批节点已由其他审批人通过，本待办自动取消",
          markActed: true,
        });
      }
    }
    nodeCompleted = true;
  } else if (approvalMode === "countersign") {
    // 蓝凌标准「会签」：必须所有审批人全部通过
    const hasRemaining = siblingTasks.some(
      (t) => t.taskStatus === "pending" || t.taskStatus === "waiting",
    );
    if (!hasRemaining) {
      nodeCompleted = true;
    }
  }

  if (nodeCompleted) {
    recordNodeRunUpdate(state, nodeRun.id, { status: "completed" });
    const outgoingEdges = outgoingBySource.get(graphNode.id) ?? [];
    const nextQueue = outgoingEdges.map((edge) => ({
      nodeId: edge.target,
      arrivedFromNodeId: graphNode.id,
    }));
    advanceQueue(graph, context, state, nextQueue, generateId);
  }

  const outcome = deriveOutcome(state, context);

  // 如果节点已完成但整个流程还未终结，通知发起人阶段进度
  if (nodeCompleted && outcome.instanceStatus === "running" && context.creatorId !== actorProfileId) {
    const progressTitle =
      graphNode.id === "department_review" ? "部门审批已通过" : `${graphNode.name}已通过`;
    const progressBody =
      graphNode.id === "department_review" && outcome.documentStatus === "in_final_review"
        ? `${context.title} 已通过部门审批，已流转至行政终审。`
        : `${context.title} 已通过「${graphNode.name}」，当前流转至「${outcome.currentStep}」。`;
    state.notifications.push({
      recipientId: context.creatorId,
      approvalTaskId: null,
      title: progressTitle,
      body: progressBody,
    });
  }

  const auditAction =
    outcome.instanceStatus === "completed"
      ? "approval.final_approved"
      : graphNode.id === "department_review" && nodeCompleted
        ? "approval.department_approved"
        : "approval.task_approved";

  state.auditLogs.push({
    action: auditAction,
    details: {
      instanceId,
      taskId: targetTask.id,
      nodeId: graphNode.id,
      nodeName: graphNode.name,
      approvalMode,
      nodeCompleted,
      comment: normalizedComment,
      nextStep: outcome.currentStep,
    },
  });

  return {
    instanceId,
    instanceStatus: outcome.instanceStatus,
    documentStatus: outcome.documentStatus,
    currentStep: outcome.currentStep,
    currentTaskId: outcome.currentTaskId,
    allowSelfApprove: Boolean(graphNode.allowSelfApprove),
    insertNodeRuns: state.insertNodeRuns,
    updateNodeRuns: Array.from(state.updateNodeRuns.values()),
    insertTasks: state.insertTasks,
    updateTasks: Array.from(state.updateTasks.values()),
    insertCcRecipients: state.insertCcRecipients,
    notifications: state.notifications,
    auditLogs: state.auditLogs,
  };
}

export type ReturnToHistoryNodeInput = {
  instanceId: string;
  graph: BpmWorkflowGraph;
  context: BpmEvaluationContext;
  nodeRuns: WorkflowNodeRunState[];
  actorProfileId: string;
  taskId: string;
  targetNodeId: string;
  comment: string;
  generateId?: IdGenerator;
};

/**
 * 退回至此前已完成的历史审批节点，重新激活该节点并按其原审批模式（串行/并行/会签）生成新工作项。
 */
export function returnToHistoryNode(input: ReturnToHistoryNodeInput): BpmTransitionPlan {
  const {
    instanceId,
    graph,
    context,
    nodeRuns,
    actorProfileId,
    taskId,
    targetNodeId,
    comment,
    generateId = defaultGenerateId,
  } = input;

  const normalizedComment = comment.trim();
  if (!normalizedComment) {
    throw new Error("退回意见不能为空");
  }

  const targetGraphNode = graph.nodes.find((n) => n.id === targetNodeId);
  if (!targetGraphNode || targetGraphNode.type !== "approval") {
    throw new Error("只能退回至此前已完成的历史审批节点或起草节点");
  }

  const completedHistoryRuns = nodeRuns.filter(
    (nr) => nr.nodeId === targetNodeId && nr.nodeType === "approval" && nr.status === "completed",
  );
  if (completedHistoryRuns.length === 0) {
    throw new Error("只能退回至此前已完成的历史审批节点或起草节点");
  }

  const approvalMode: BpmApprovalMode = targetGraphNode.approvalMode ?? "serial";
  const resolved = resolveAssignees({
    rule: targetGraphNode.assigneeRule,
    creatorId: context.creatorId,
    directory: context.directory,
    allowSelf: Boolean(targetGraphNode.allowSelfApprove),
    emptyStrategy: targetGraphNode.emptyAssigneeStrategy ?? "fallback_admin",
    nodeName: targetGraphNode.name,
  });

  if (resolved.assigneeIds.length === 0) {
    throw new Error(`退回目标节点「${targetGraphNode.name}」未找到可用处理人`);
  }

  const newNodeRunId = generateId();
  const insertNodeRuns: BpmInsertNodeRun[] = [
    {
      id: newNodeRunId,
      nodeId: targetGraphNode.id,
      nodeType: "approval",
      nodeName: targetGraphNode.name,
      approvalMode,
      status: "active",
      metadata: {
        returnedFromTaskId: taskId,
        assigneeIds: resolved.assigneeIds,
        returnReason: normalizedComment,
      },
    },
  ];

  const insertTasks: BpmInsertTask[] = [];
  const notifications: BpmNotificationCommand[] = [];

  resolved.assigneeIds.forEach((assigneeId, idx) => {
    const newTaskId = generateId();
    const taskStatus: "pending" | "waiting" =
      approvalMode === "serial" && idx > 0 ? "waiting" : "pending";

    insertTasks.push({
      id: newTaskId,
      nodeRunId: newNodeRunId,
      assigneeId,
      stepKey: targetGraphNode.id,
      stepName: targetGraphNode.name,
      sequenceNo: idx + 1,
      taskStatus,
    });

    if (taskStatus === "pending") {
      notifications.push({
        recipientId: assigneeId,
        approvalTaskId: newTaskId,
        title: "退回重审待办",
        body: `${context.title} 已退回至「${targetGraphNode.name}」，需重新审批。`,
      });
    }
  });

  if (context.creatorId !== actorProfileId) {
    notifications.push({
      recipientId: context.creatorId,
      approvalTaskId: null,
      title: "流程退回重审",
      body: `${context.title} 已退回至「${targetGraphNode.name}」重新审批。`,
    });
  }

  let documentStatus: DocumentStatus = "in_review";
  if (targetGraphNode.id === "department_review") {
    documentStatus = "in_department_review";
  } else if (targetGraphNode.id === "final_review") {
    documentStatus = "in_final_review";
  }

  const firstPendingTaskId = insertTasks.find((t) => t.taskStatus === "pending")?.id ?? null;

  return {
    instanceId,
    instanceStatus: "running",
    documentStatus,
    currentStep: targetGraphNode.name,
    currentTaskId: firstPendingTaskId,
    insertNodeRuns,
    updateNodeRuns: [],
    insertTasks,
    updateTasks: [],
    insertCcRecipients: [],
    notifications,
    auditLogs: [
      {
        action: "approval.returned_to_node",
        details: {
          instanceId,
          taskId,
          targetNodeId: targetGraphNode.id,
          targetNodeName: targetGraphNode.name,
          newNodeRunId,
          comment: normalizedComment,
        },
      },
    ],
  };
}

/**
 * 发起前无副作用预览整条 BPM 路由，返回按当前表单与组织树解析出的预计流转路径。
 */
export function previewWorkflowRoute(
  graph: BpmWorkflowGraph,
  context: BpmEvaluationContext,
): PreviewRouteStep[] {
  const validation = validateWorkflowGraph(graph);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const { nodesById, outgoingBySource, incomingByTarget } = indexGraph(graph);
  const profileNameMap = new Map(context.directory.profiles.map((p) => [p.id, p.name]));
  const startNode = graph.nodes.find((node) => node.type === "start")!;

  const result: PreviewRouteStep[] = [];
  const queue: Array<{ nodeId: string; arrivedFrom: string | null }> = [
    { nodeId: startNode.id, arrivedFrom: null },
  ];
  const joinArrivals = new Map<string, Set<string>>();
  let guard = 0;

  while (queue.length > 0 && guard < MAX_AUTO_ADVANCE_STEPS) {
    guard += 1;
    const item = queue.shift()!;
    const node = nodesById.get(item.nodeId);
    if (!node) {
      continue;
    }

    const outgoing = outgoingBySource.get(node.id) ?? [];

    if (node.type === "start" || node.type === "end" || node.type === "parallel_split") {
      result.push({
        nodeId: node.id,
        nodeType: node.type,
        nodeName: node.name,
        assigneeIds: [],
        assigneeNames: [],
      });
      for (const edge of outgoing) {
        queue.push({ nodeId: edge.target, arrivedFrom: node.id });
      }
      continue;
    }

    if (node.type === "condition") {
      const matched = selectConditionOutgoingEdge(outgoing, context);
      result.push({
        nodeId: node.id,
        nodeType: "condition",
        nodeName: node.name,
        assigneeIds: [],
        assigneeNames: [],
        note: matched ? `命中分支：${matched.label || matched.target}` : "未命中任何分支",
      });
      if (matched) {
        queue.push({ nodeId: matched.target, arrivedFrom: node.id });
      }
      continue;
    }

    if (node.type === "parallel_join") {
      const required = Array.from(new Set((incomingByTarget.get(node.id) ?? []).map((e) => e.source)));
      const arrived = joinArrivals.get(node.id) ?? new Set<string>();
      if (item.arrivedFrom) {
        arrived.add(item.arrivedFrom);
      }
      joinArrivals.set(node.id, arrived);

      if (required.every((src) => arrived.has(src))) {
        result.push({
          nodeId: node.id,
          nodeType: "parallel_join",
          nodeName: node.name,
          assigneeIds: [],
          assigneeNames: [],
        });
        for (const edge of outgoing) {
          queue.push({ nodeId: edge.target, arrivedFrom: node.id });
        }
      }
      continue;
    }

    if (node.type === "approval" || node.type === "cc") {
      try {
        const resolved = resolveAssignees({
          rule: node.assigneeRule,
          creatorId: context.creatorId,
          directory: context.directory,
          allowSelf: node.type === "cc" ? true : Boolean(node.allowSelfApprove),
          emptyStrategy: node.type === "cc" ? "auto_skip" : (node.emptyAssigneeStrategy ?? "error"),
          nodeName: node.name,
        });
        result.push({
          nodeId: node.id,
          nodeType: node.type,
          nodeName: node.name,
          approvalMode: node.type === "approval" ? (node.approvalMode ?? "serial") : undefined,
          assigneeIds: resolved.assigneeIds,
          assigneeNames: resolved.assigneeIds.map((id) => profileNameMap.get(id) ?? "未知用户"),
          skipped: resolved.skipped,
          note: resolved.reason,
        });
      } catch (err) {
        result.push({
          nodeId: node.id,
          nodeType: node.type,
          nodeName: node.name,
          approvalMode: node.type === "approval" ? (node.approvalMode ?? "serial") : undefined,
          assigneeIds: [],
          assigneeNames: [],
          note: err instanceof Error ? err.message : "未解析到处理人",
        });
      }

      for (const edge of outgoing) {
        queue.push({ nodeId: edge.target, arrivedFrom: node.id });
      }
    }
  }

  return result;
}
