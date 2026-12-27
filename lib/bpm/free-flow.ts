import type {
  BpmApprovalMode,
  BpmGraphEdge,
  BpmGraphNode,
  BpmWorkflowGraph,
} from "@/lib/bpm/types";

export const ADMIN_PUBLISH_CONFIRM_NODE_ID = "admin_publish_confirm";
export const FREE_FLOW_END_CC_NODE_ID = "free_flow_cc";

export type PublishCategory = "red_header" | "notice" | "news" | "policy";
export type PublishScopeType = "all" | "departments";

export const publishCategoryLabels: Record<PublishCategory, string> = {
  red_header: "红头文件",
  notice: "重要通知",
  news: "集团新闻",
  policy: "规章制度",
};

export const publishScopeLabels: Record<PublishScopeType, string> = {
  all: "全集团可见",
  departments: "指定机构 / 部门可见",
};

export type FreeFlowApprovalStep = {
  id: string;
  name: string;
  approvalMode: BpmApprovalMode;
  assigneeIds: string[];
};

export type DocumentPublishConfig = {
  shouldPublish: boolean;
  category: PublishCategory;
  scopeType: PublishScopeType;
  scopeDepartmentIds: string[];
  docNumber?: string;
  isPinned?: boolean;
  coverImageUrl?: string;
  headerOrgName?: string;
  recipientOrg?: string;
  signOrgName?: string;
  issueDate?: string;
  printOrgName?: string;
};

export type FreeFlowPlanConfig = {
  steps: FreeFlowApprovalStep[];
  enableCc: boolean;
  ccRecipientIds: string[];
  publishConfig: DocumentPublishConfig;
};

export function createDefaultPublishConfig(): DocumentPublishConfig {
  return {
    shouldPublish: false,
    category: "notice",
    scopeType: "all",
    scopeDepartmentIds: [],
  };
}

export function normalizePublishConfig(raw: unknown): DocumentPublishConfig {
  const base = createDefaultPublishConfig();
  if (!raw || typeof raw !== "object") {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  const rawCategory = typeof obj.category === "string" ? obj.category : "notice";
  const category: PublishCategory =
    rawCategory === "red_header" ||
    rawCategory === "notice" ||
    rawCategory === "news" ||
    rawCategory === "policy"
      ? rawCategory
      : "notice";
  const scopeType: PublishScopeType =
    obj.scopeType === "departments" ? "departments" : "all";
  const scopeDepartmentIds = Array.isArray(obj.scopeDepartmentIds)
    ? Array.from(new Set(obj.scopeDepartmentIds.map((v) => String(v).trim()).filter(Boolean)))
    : [];

  return {
    shouldPublish: Boolean(obj.shouldPublish),
    category,
    scopeType,
    scopeDepartmentIds,
    ...(typeof obj.docNumber === "string" && obj.docNumber.trim()
      ? { docNumber: obj.docNumber.trim() }
      : {}),
    ...(typeof obj.isPinned === "boolean" ? { isPinned: obj.isPinned } : {}),
    ...(typeof obj.coverImageUrl === "string" && obj.coverImageUrl.trim()
      ? { coverImageUrl: obj.coverImageUrl.trim() }
      : {}),
    ...(typeof obj.headerOrgName === "string" && obj.headerOrgName.trim()
      ? { headerOrgName: obj.headerOrgName.trim() }
      : {}),
    ...(typeof obj.recipientOrg === "string" && obj.recipientOrg.trim()
      ? { recipientOrg: obj.recipientOrg.trim() }
      : {}),
    ...(typeof obj.signOrgName === "string" && obj.signOrgName.trim()
      ? { signOrgName: obj.signOrgName.trim() }
      : {}),
    ...(typeof obj.issueDate === "string" && obj.issueDate.trim()
      ? { issueDate: obj.issueDate.trim() }
      : {}),
    ...(typeof obj.printOrgName === "string" && obj.printOrgName.trim()
      ? { printOrgName: obj.printOrgName.trim() }
      : {}),
  };
}

export function validateFreeFlowPlan(
  plan: FreeFlowPlanConfig,
): { ok: true } | { ok: false; error: string } {
  const validSteps = plan.steps.filter((step) => step.name.trim().length > 0 || step.assigneeIds.length > 0);

  if (validSteps.length === 0 && !plan.publishConfig.shouldPublish) {
    return {
      ok: false,
      error: "请至少配置一个审批节点（或勾选需要发布交由 OA 管理员确认发布）",
    };
  }

  for (let idx = 0; idx < validSteps.length; idx += 1) {
    const step = validSteps[idx];
    if (!step.name.trim()) {
      return { ok: false, error: `第 ${idx + 1} 个审批节点名称不能为空` };
    }
    if (!step.assigneeIds || step.assigneeIds.length === 0) {
      return { ok: false, error: `审批节点「${step.name.trim()}」至少需要选择一位审批人` };
    }
  }

  if (plan.enableCc && plan.ccRecipientIds.length === 0) {
    return { ok: false, error: "已勾选审批完成后抄送，请至少选择一位抄送人" };
  }

  if (
    plan.publishConfig.shouldPublish &&
    plan.publishConfig.scopeType === "departments" &&
    plan.publishConfig.scopeDepartmentIds.length === 0
  ) {
    return { ok: false, error: "已选择按指定机构/部门发布，请至少勾选一个可见组织" };
  }

  return { ok: true };
}

/**
 * 将起草人自由编排的步骤、可选末尾抄送与可选 OA 管理员确认发布编译为标准 BPM 有向图。
 */
export function compileFreeFlowToWorkflowGraph(plan: FreeFlowPlanConfig): BpmWorkflowGraph {
  const validation = validateFreeFlowPlan(plan);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const nodes: BpmGraphNode[] = [];
  const edges: BpmGraphEdge[] = [];
  const spacingX = 260;
  const baseY = 150;
  let col = 0;

  const pushNode = (node: Omit<BpmGraphNode, "position">) => {
    const fullNode: BpmGraphNode = {
      ...node,
      position: { x: 60 + col * spacingX, y: baseY },
    };
    col += 1;
    if (nodes.length > 0) {
      const prev = nodes[nodes.length - 1];
      edges.push({
        id: `e_${prev.id}_${fullNode.id}`,
        source: prev.id,
        target: fullNode.id,
      });
    }
    nodes.push(fullNode);
  };

  pushNode({
    id: "start",
    type: "start",
    name: "发起起草",
  });

  const usedIds = new Set<string>(["start", "end", ADMIN_PUBLISH_CONFIRM_NODE_ID, FREE_FLOW_END_CC_NODE_ID]);
  plan.steps.forEach((step, idx) => {
    const cleanedAssignees = Array.from(new Set(step.assigneeIds.map((id) => id.trim()).filter(Boolean)));
    if (cleanedAssignees.length === 0) {
      return;
    }
    let nodeId = step.id?.trim() || `step_${idx + 1}`;
    if (usedIds.has(nodeId)) {
      nodeId = `step_${idx + 1}_${Date.now().toString(36)}`;
    }
    usedIds.add(nodeId);

    pushNode({
      id: nodeId,
      type: "approval",
      name: step.name.trim() || `审批节点 ${idx + 1}`,
      approvalMode: step.approvalMode ?? "serial",
      assigneeRule: {
        type: "specific_users",
        profileIds: cleanedAssignees,
      },
      emptyAssigneeStrategy: "error",
      allowSelfApprove: false,
    });
  });

  if (plan.publishConfig.shouldPublish) {
    pushNode({
      id: ADMIN_PUBLISH_CONFIRM_NODE_ID,
      type: "approval",
      name: "OA 管理员确认发布",
      approvalMode: "parallel",
      assigneeRule: {
        type: "role_line",
        roleKey: "admin",
        selectionMode: "all",
      },
      emptyAssigneeStrategy: "error",
      // 允许管理员本人发起并最终确认发布
      allowSelfApprove: true,
    });
  }

  const cleanedCcIds = Array.from(new Set(plan.ccRecipientIds.map((id) => id.trim()).filter(Boolean)));
  if (plan.enableCc && cleanedCcIds.length > 0) {
    pushNode({
      id: FREE_FLOW_END_CC_NODE_ID,
      type: "cc",
      name: "审批完成抄送",
      assigneeRule: {
        type: "specific_users",
        profileIds: cleanedCcIds,
      },
    });
  }

  pushNode({
    id: "end",
    type: "end",
    name: "流程结束",
  });

  return {
    version: 1,
    nodes,
    edges,
  };
}

/**
 * 从已保存的草稿自定义 BPM 图与发布配置反解析回自由步骤编排器状态，供草稿再次编辑使用。
 */
export function extractFreeFlowFromGraph(
  graph: BpmWorkflowGraph | undefined,
  publishConfigRaw?: unknown,
): FreeFlowPlanConfig {
  const publishConfig = normalizePublishConfig(publishConfigRaw);
  if (!graph || !Array.isArray(graph.nodes)) {
    return {
      steps: [],
      enableCc: false,
      ccRecipientIds: [],
      publishConfig,
    };
  }

  const steps: FreeFlowApprovalStep[] = [];
  let enableCc = false;
  let ccRecipientIds: string[] = [];
  let hasPublishNode = false;

  for (const node of graph.nodes) {
    if (node.id === ADMIN_PUBLISH_CONFIRM_NODE_ID) {
      hasPublishNode = true;
      continue;
    }
    if (node.type === "cc" && node.assigneeRule?.type === "specific_users") {
      enableCc = node.assigneeRule.profileIds.length > 0;
      ccRecipientIds = [...node.assigneeRule.profileIds];
      continue;
    }
    if (node.type === "approval" && node.assigneeRule?.type === "specific_users") {
      steps.push({
        id: node.id,
        name: node.name,
        approvalMode: node.approvalMode ?? "serial",
        assigneeIds: [...node.assigneeRule.profileIds],
      });
    }
  }

  return {
    steps,
    enableCc,
    ccRecipientIds,
    publishConfig: {
      ...publishConfig,
      shouldPublish: publishConfig.shouldPublish || hasPublishNode,
    },
  };
}
