import { buildDefaultGeneralDocumentGraph, validateWorkflowGraph } from "@/lib/bpm/engine";
import type { BpmWorkflowGraph, OrgDirectorySnapshot } from "@/lib/bpm/types";

export type TemplateFieldType = "text" | "textarea" | "number" | "date" | "select";
export type WorkflowFlowMode = "fixed" | "free_flow";

export const workflowFlowModeLabels: Record<WorkflowFlowMode, string> = {
  fixed: "固定画布模式",
  free_flow: "自由流模式",
};

export type WorkflowTemplateField = {
  key: string;
  label: string;
  type: TemplateFieldType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
};

export type WorkflowTemplateRecord = {
  id: string;
  key: string;
  name: string;
  description: string;
  flowMode: WorkflowFlowMode;
  version: number;
  isActive: boolean;
  fields: WorkflowTemplateField[];
  workflowGraph: BpmWorkflowGraph;
  updatedAt: string;
};

type TemplateRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  flow_mode?: string | null;
  version: number | null;
  is_active: boolean;
  fields: unknown;
  workflow_graph: unknown;
  updated_at: string;
};

type QueryLike = {
  select: (columns?: string) => QueryLike;
  eq: (column: string, value: string | boolean) => QueryLike;
  order: (column: string, options?: { ascending?: boolean }) => QueryLike;
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
} & PromiseLike<{ data: unknown; error: unknown }>;

export type WorkflowTemplateClient = {
  from: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

function query(client: WorkflowTemplateClient, table: string): QueryLike {
  return client.from(table) as QueryLike;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "流程模板查询失败";
}

function formatDate(value: string | null | undefined) {
  return value ? value.replace("T", " ").slice(0, 16) : "";
}

const RESERVED_GENERAL_FIELD_KEYS = new Set(["title", "body", "urgency"]);

export function normalizeTemplateFields(raw: unknown, templateKey?: string): WorkflowTemplateField[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const fields: WorkflowTemplateField[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const obj = item as Record<string, unknown>;
    const key = typeof obj.key === "string" ? obj.key.trim() : "";
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    if (!key || !label) {
      continue;
    }
    // 兼容第 1 批 general_document 里内置的 title/body/urgency 基础字段，不重复作为自定义扩展字段渲染
    if (templateKey === "general_document" && RESERVED_GENERAL_FIELD_KEYS.has(key)) {
      continue;
    }
    const rawType = typeof obj.type === "string" ? obj.type : "text";
    const type: TemplateFieldType =
      rawType === "textarea" || rawType === "number" || rawType === "date" || rawType === "select"
        ? rawType
        : "text";
    const options = Array.isArray(obj.options)
      ? obj.options.map((opt) => String(opt).trim()).filter(Boolean)
      : undefined;
    fields.push({
      key,
      label,
      type,
      required: Boolean(obj.required),
      ...(options && options.length > 0 ? { options } : {}),
      ...(typeof obj.placeholder === "string" && obj.placeholder.trim()
        ? { placeholder: obj.placeholder.trim() }
        : {}),
    });
  }
  return fields;
}

export function normalizeWorkflowGraph(raw: unknown): BpmWorkflowGraph {
  if (
    raw &&
    typeof raw === "object" &&
    "nodes" in raw &&
    "edges" in raw &&
    Array.isArray((raw as BpmWorkflowGraph).nodes) &&
    Array.isArray((raw as BpmWorkflowGraph).edges)
  ) {
    const g = raw as BpmWorkflowGraph;
    return {
      version: typeof g.version === "number" ? g.version : 1,
      nodes: g.nodes,
      edges: g.edges,
    };
  }
  return buildDefaultGeneralDocumentGraph();
}

function mapTemplateRow(row: TemplateRow): WorkflowTemplateRecord {
  const flowMode: WorkflowFlowMode = row.flow_mode === "free_flow" ? "free_flow" : "fixed";
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description ?? "",
    flowMode,
    version: row.version ?? 1,
    isActive: row.is_active,
    fields: normalizeTemplateFields(row.fields, row.key),
    workflowGraph: normalizeWorkflowGraph(row.workflow_graph),
    updatedAt: formatDate(row.updated_at),
  };
}

export async function listWorkflowTemplates(
  client: WorkflowTemplateClient,
  options?: { onlyActive?: boolean },
): Promise<WorkflowTemplateRecord[]> {
  let req = query(client, "document_templates").select(
    "id,key,name,description,flow_mode,version,is_active,fields,workflow_graph,updated_at",
  );
  if (options?.onlyActive) {
    req = req.eq("is_active", true);
  }
  const { data, error } = await req.order("created_at", { ascending: true });
  if (error) {
    throw new Error(errorMessage(error));
  }
  return ((data as TemplateRow[] | null) ?? []).map(mapTemplateRow);
}

export async function getWorkflowTemplateById(
  client: WorkflowTemplateClient,
  templateId: string,
): Promise<WorkflowTemplateRecord | null> {
  const { data, error } = await query(client, "document_templates")
    .select("id,key,name,description,flow_mode,version,is_active,fields,workflow_graph,updated_at")
    .eq("id", templateId)
    .maybeSingle();

  if (error) {
    throw new Error(errorMessage(error));
  }
  return data ? mapTemplateRow(data as TemplateRow) : null;
}

export async function loadOrgDirectory(client: WorkflowTemplateClient): Promise<OrgDirectorySnapshot> {
  const result = await client.rpc?.("get_org_directory");
  if (!result || result.error) {
    throw new Error(errorMessage(result?.error ?? "无法读取组织目录"));
  }
  const raw = (result.data && typeof result.data === "object" ? result.data : {}) as Partial<OrgDirectorySnapshot>;
  return {
    departments: Array.isArray(raw.departments) ? raw.departments : [],
    positions: Array.isArray(raw.positions) ? raw.positions : [],
    profiles: Array.isArray(raw.profiles) ? raw.profiles : [],
    roles: Array.isArray(raw.roles) ? raw.roles : [],
  };
}

export function createStarterWorkflowGraph(): BpmWorkflowGraph {
  return {
    version: 1,
    nodes: [
      {
        id: "start",
        type: "start",
        name: "发起申请",
        position: { x: 60, y: 150 },
      },
      {
        id: "approval_1",
        type: "approval",
        name: "部门主管审批",
        position: { x: 320, y: 150 },
        approvalMode: "serial",
        assigneeRule: { type: "current_department_leader" },
        emptyAssigneeStrategy: "fallback_admin",
        allowSelfApprove: false,
      },
      {
        id: "end",
        type: "end",
        name: "流程结束",
        position: { x: 620, y: 150 },
      },
    ],
    edges: [
      { id: "e_start_1", source: "start", target: "approval_1" },
      { id: "e_1_end", source: "approval_1", target: "end" },
    ],
  };
}

/**
 * 基于 BFS 拓扑层级对有向图执行一键横向自动排版（左 -> 右）。
 */
export function autoLayoutWorkflowGraph(graph: BpmWorkflowGraph): BpmWorkflowGraph {
  const outgoing = new Map<string, string[]>();
  for (const node of graph.nodes) {
    outgoing.set(node.id, []);
  }
  for (const edge of graph.edges) {
    outgoing.get(edge.source)?.push(edge.target);
  }

  const levelById = new Map<string, number>();
  const startNode = graph.nodes.find((n) => n.type === "start") ?? graph.nodes[0];
  if (startNode) {
    const queue: string[] = [startNode.id];
    levelById.set(startNode.id, 0);
    while (queue.length > 0) {
      const current = queue.shift()!;
      const curLevel = levelById.get(current) ?? 0;
      for (const nextId of outgoing.get(current) ?? []) {
        const nextLevel = curLevel + 1;
        if ((levelById.get(nextId) ?? -1) < nextLevel && nextLevel < graph.nodes.length + 2) {
          levelById.set(nextId, nextLevel);
          queue.push(nextId);
        }
      }
    }
  }

  const buckets = new Map<number, string[]>();
  for (const node of graph.nodes) {
    const level = levelById.get(node.id) ?? 0;
    const list = buckets.get(level) ?? [];
    list.push(node.id);
    buckets.set(level, list);
  }

  const posById = new Map<string, { x: number; y: number }>();
  for (const [level, ids] of buckets.entries()) {
    const totalHeight = (ids.length - 1) * 140;
    const startY = Math.max(60, 180 - totalHeight / 2);
    ids.forEach((id, idx) => {
      posById.set(id, {
        x: 60 + level * 260,
        y: Math.round(startY + idx * 140),
      });
    });
  }

  return {
    ...graph,
    nodes: graph.nodes.map((node) => ({
      ...node,
      position: posById.get(node.id) ?? node.position,
    })),
  };
}

export function validateWorkflowTemplatePayload(input: {
  templateId?: string | null;
  key: string;
  name: string;
  fields: WorkflowTemplateField[];
  graph: BpmWorkflowGraph;
}): { ok: true } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "流程名称不能为空" };
  }

  if (!input.templateId) {
    const key = input.key.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{1,48}$/.test(key)) {
      return {
        ok: false,
        error: "流程标识必须以小写字母开头，仅含小写字母、数字和下划线（2-49位）",
      };
    }
  }

  const fieldKeys = new Set<string>();
  for (const field of input.fields) {
    const fKey = field.key.trim();
    const fLabel = field.label.trim();
    if (!fKey || !/^[a-z][a-z0-9_]{0,40}$/.test(fKey)) {
      return { ok: false, error: `表单字段标识格式无效：${fKey || "(空)"}（须以小写字母开头）` };
    }
    if (!fLabel) {
      return { ok: false, error: `表单字段「${fKey}」缺少中文名称` };
    }
    if (fieldKeys.has(fKey)) {
      return { ok: false, error: `表单字段标识重复：${fKey}` };
    }
    fieldKeys.add(fKey);
  }

  return validateWorkflowGraph(input.graph);
}

export const templateFieldTypeLabels: Record<TemplateFieldType, string> = {
  text: "单行文本",
  textarea: "多行文本",
  number: "数值",
  date: "日期",
  select: "下拉单选",
};
