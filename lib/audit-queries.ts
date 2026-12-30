export type AuditCategory =
  | "all"
  | "auth"
  | "document"
  | "approval"
  | "attachment"
  | "portal"
  | "integration"
  | "admin";

export const auditCategoryLabels: Record<AuditCategory, string> = {
  all: "全部类别",
  auth: "认证会话",
  document: "公文流转",
  approval: "审批决策",
  attachment: "附件管理",
  portal: "门户发布",
  integration: "开放接口",
  admin: "组织与权限",
};

export const auditActionMeta: Record<
  string,
  { label: string; category: Exclude<AuditCategory, "all"> }
> = {
  "auth.login": { label: "用户登录", category: "auth" },
  "auth.logout": { label: "用户退出", category: "auth" },
  "document.draft_saved": { label: "保存草稿", category: "document" },
  "document.submitted": { label: "提交审批", category: "document" },
  "document.withdrawn": { label: "撤回公文", category: "document" },
  "document.cc_added": { label: "追加抄送", category: "document" },
  "document.reminded": { label: "发起催办", category: "document" },
  "approval.department_approved": { label: "部门审批通过", category: "approval" },
  "approval.final_approved": { label: "终审审批通过", category: "approval" },
  "approval.task_approved": { label: "节点审批通过", category: "approval" },
  "approval.rejected": { label: "退回起草节点", category: "approval" },
  "approval.returned_to_node": { label: "退回历史节点", category: "approval" },
  "approval.transferred": { label: "审批转办", category: "approval" },
  "attachment.uploaded": { label: "上传附件", category: "attachment" },
  "attachment.deleted": { label: "删除附件", category: "attachment" },
  "portal.article_published": { label: "确认发布到门户", category: "portal" },
  "portal.article_quick_published": { label: "门户快速发布", category: "portal" },
  "portal.article_updated": { label: "编辑门户内容", category: "portal" },
  "portal.article_republished": { label: "修订并重新发布", category: "portal" },
  "portal.article_unpublished": { label: "下架门户内容", category: "portal" },
  "external.workflow_started": { label: "外部接口发起流程", category: "integration" },
  "integration.client_created": { label: "新建开放接口应用", category: "integration" },
  "integration.client_updated": { label: "更新开放接口配置", category: "integration" },
  "integration.client_key_rotated": { label: "轮换接口密钥", category: "integration" },
  "integration.client_toggled": { label: "启停开放接口应用", category: "integration" },
  "integration.webhook_retried": { label: "手动重推回调", category: "integration" },
  "admin.department_created": { label: "新建组织节点", category: "admin" },
  "admin.department_updated": { label: "更新组织节点", category: "admin" },
  "admin.department_deleted": { label: "删除组织节点", category: "admin" },
  "admin.position_created": { label: "新建岗位", category: "admin" },
  "admin.position_deleted": { label: "删除岗位", category: "admin" },
  "admin.user_created": { label: "创建用户账号", category: "admin" },
  "admin.user_updated": { label: "更新用户档案", category: "admin" },
  "admin.user_password_reset": { label: "重置用户密码", category: "admin" },
  "admin.role_created": { label: "新建业务角色线", category: "admin" },
  "admin.role_deleted": { label: "删除业务角色线", category: "admin" },
  "admin.role_permissions_updated": { label: "更新角色权限矩阵", category: "admin" },
  "admin.workflow_toggled": { label: "启停流程模板", category: "admin" },
  "seal.created": { label: "生成电子印章", category: "admin" },
  "seal.batch_generated": { label: "批量生成部门印章", category: "admin" },
  "seal.updated": { label: "更新印章配置", category: "admin" },
  "seal.toggled": { label: "启停电子印章", category: "admin" },
  "seal.deleted": { label: "删除未使用印章", category: "admin" },
  "seal.applied": { label: "公文加盖印章", category: "document" },
  "seal.revoked": { label: "撤销公文用印", category: "document" },
};

export type AuditLogItem = {
  id: string;
  action: string;
  actionLabel: string;
  category: Exclude<AuditCategory, "all">;
  actorId: string | null;
  actorName: string;
  actorEmail: string;
  documentId: string | null;
  documentTitle: string;
  details: Record<string, unknown>;
  detailSummary: string;
  createdAt: string;
};

export type AuditActorOption = {
  id: string;
  name: string;
  email: string;
};

export type AuditLogQueryFilters = {
  keyword?: string;
  category?: AuditCategory;
  action?: string;
  actorId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
};

export type AuditLogPageResult = {
  items: AuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type RawAuditLogRow = {
  id: string;
  actor_id: string | null;
  document_id: string | null;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
  profiles?: { name?: string; email?: string } | { name?: string; email?: string }[] | null;
  documents?: { title?: string } | { title?: string }[] | null;
};

type RawProfileRow = {
  id: string;
  name: string;
  email: string;
};

type AuditQueryLike = {
  select: (columns: string, options?: { count?: "exact" }) => AuditQueryLike;
  eq: (column: string, value: string) => AuditQueryLike;
  in: (column: string, values: string[]) => AuditQueryLike;
  gte: (column: string, value: string) => AuditQueryLike;
  lte: (column: string, value: string) => AuditQueryLike;
  order: (column: string, options?: { ascending?: boolean }) => AuditQueryLike;
  range: (from: number, to: number) => AuditQueryLike;
  limit: (count: number) => AuditQueryLike;
} & PromiseLike<{ data: unknown; count?: number | null; error: unknown }>;

export type AuditQueryClient = {
  from: (table: string) => unknown;
};

export function resolveAuditActionMeta(action: string): {
  label: string;
  category: Exclude<AuditCategory, "all">;
} {
  const known = auditActionMeta[action];
  if (known) {
    return known;
  }
  if (action.startsWith("auth.")) return { label: action, category: "auth" };
  if (action.startsWith("document.")) return { label: action, category: "document" };
  if (action.startsWith("approval.")) return { label: action, category: "approval" };
  if (action.startsWith("attachment.")) return { label: action, category: "attachment" };
  if (action.startsWith("portal.")) return { label: action, category: "portal" };
  if (action.startsWith("external.") || action.startsWith("integration.")) {
    return { label: action, category: "integration" };
  }
  return { label: action, category: "admin" };
}

export function actionsForCategory(category: AuditCategory): string[] | null {
  if (category === "all") {
    return null;
  }
  return Object.entries(auditActionMeta)
    .filter(([, meta]) => meta.category === category)
    .map(([action]) => action);
}

export function summarizeAuditDetails(
  action: string,
  details: Record<string, unknown> | null | undefined,
): string {
  if (!details || typeof details !== "object" || Object.keys(details).length === 0) {
    return "—";
  }

  const parts: string[] = [];
  const str = (key: string) => {
    const val = details[key];
    return typeof val === "string" && val.trim() ? val.trim() : "";
  };

  if (str("title")) parts.push(`标题：${str("title")}`);
  if (str("name")) parts.push(`名称：${str("name")}`);
  if (str("clientKey")) parts.push(`应用：${str("clientKey")}`);
  if (str("externalBizId")) parts.push(`外部单号：${str("externalBizId")}`);
  if (str("templateKey")) parts.push(`模板：${str("templateKey")}`);
  if (str("fileName")) parts.push(`附件：${str("fileName")}`);
  if (str("targetNodeName")) parts.push(`退回节点：${str("targetNodeName")}`);
  if (str("comment")) parts.push(`意见：${str("comment")}`);
  if (str("reason")) parts.push(`原因：${str("reason")}`);
  if (typeof details.permissionCount === "number") {
    parts.push(`权限数：${details.permissionCount}`);
  }
  if (typeof details.addedCount === "number") {
    parts.push(`抄送人数：${details.addedCount}`);
  }
  if (typeof details.remindedCount === "number") {
    parts.push(`催办人数：${details.remindedCount}`);
  }
  if (typeof details.isActive === "boolean") {
    parts.push(`状态：${details.isActive ? "启用" : "停用"}`);
  }
  if (str("status")) parts.push(`状态：${str("status")}`);
  if (action === "auth.login" && str("method")) {
    parts.push("方式：账号密码");
  }

  if (parts.length > 0) {
    return parts.join(" · ");
  }

  const raw = JSON.stringify(details);
  return raw.length > 96 ? `${raw.slice(0, 96)}…` : raw;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace("T", " ").slice(0, 19);
}

function mapAuditRow(row: RawAuditLogRow): AuditLogItem {
  const actor = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  const doc = Array.isArray(row.documents) ? row.documents[0] : row.documents;
  const meta = resolveAuditActionMeta(row.action);
  const details = row.details && typeof row.details === "object" ? row.details : {};

  return {
    id: row.id,
    action: row.action,
    actionLabel: meta.label,
    category: meta.category,
    actorId: row.actor_id,
    actorName: actor?.name?.trim() || (row.actor_id ? "已删除用户" : "系统"),
    actorEmail: actor?.email?.trim() || "",
    documentId: row.document_id,
    documentTitle: doc?.title?.trim() || "",
    details,
    detailSummary: summarizeAuditDetails(row.action, details),
    createdAt: formatDateTime(row.created_at),
  };
}

function errorMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return "审计日志查询失败";
}

function normalizeDateBoundary(dateStr: string | undefined, endOfDay: boolean): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  return endOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
}

export function filterAuditLogItemsByKeyword(
  items: AuditLogItem[],
  keyword: string | undefined,
): AuditLogItem[] {
  const q = keyword?.trim().toLowerCase();
  if (!q) return items;

  return items.filter((item) => {
    const haystack = [
      item.action,
      item.actionLabel,
      auditCategoryLabels[item.category],
      item.actorName,
      item.actorEmail,
      item.documentTitle,
      item.detailSummary,
      JSON.stringify(item.details),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export async function listAuditLogs(
  client: AuditQueryClient,
  filters: AuditLogQueryFilters = {},
): Promise<AuditLogPageResult> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 2000);
  const requestedPage = Math.max(filters.page ?? 1, 1);
  const keyword = filters.keyword?.trim() || "";
  const category = filters.category && filters.category in auditCategoryLabels ? filters.category : "all";
  const specificAction = filters.action?.trim() || "";
  const actorId = filters.actorId?.trim() || "";
  const fromIso = normalizeDateBoundary(filters.dateFrom, false);
  const toIso = normalizeDateBoundary(filters.dateTo, true);

  let req = (client.from("audit_logs") as AuditQueryLike).select(
    "id,actor_id,document_id,action,details,created_at,profiles(name,email),documents(title)",
    { count: "exact" },
  );

  if (actorId) {
    req = req.eq("actor_id", actorId);
  }
  if (specificAction) {
    req = req.eq("action", specificAction);
  } else {
    const categoryActions = actionsForCategory(category);
    if (categoryActions && categoryActions.length > 0) {
      req = req.in("action", categoryActions);
    }
  }
  if (fromIso) {
    req = req.gte("created_at", fromIso);
  }
  if (toIso) {
    req = req.lte("created_at", toIso);
  }

  req = req.order("created_at", { ascending: false });

  if (keyword) {
    // 关键词跨操作人/公文标题/详情匹配：拉取筛选窗口内最近 1000 条后精确过滤与分页
    const { data, error } = await req.limit(1000);
    if (error) {
      throw new Error(errorMessage(error));
    }
    const mapped = ((data as RawAuditLogRow[] | null) ?? []).map(mapAuditRow);
    const filtered = filterAuditLogItemsByKeyword(mapped, keyword);
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  const from = (requestedPage - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, count, error } = await req.range(from, to);
  if (error) {
    throw new Error(errorMessage(error));
  }
  const items = ((data as RawAuditLogRow[] | null) ?? []).map(mapAuditRow);
  const total = typeof count === "number" ? count : items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    items,
    total,
    page: Math.min(requestedPage, totalPages),
    pageSize,
    totalPages,
  };
}

export async function listAuditActors(client: AuditQueryClient): Promise<AuditActorOption[]> {
  const req = (client.from("profiles") as AuditQueryLike)
    .select("id,name,email")
    .order("name", { ascending: true });
  const { data, error } = await req;
  if (error) {
    return [];
  }
  return ((data as RawProfileRow[] | null) ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
  }));
}

function escapeCsvCell(rawValue: string): string {
  const normalized = rawValue.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const safeValue = /^[=+\-@\t]/.test(normalized) ? `'${normalized}` : normalized;
  if (/[",\n]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}

export function buildAuditLogsCsv(items: AuditLogItem[]): string {
  const headers = ["时间", "事件类别", "操作动作", "动作标识", "操作人", "操作人邮箱", "关联公文", "详情摘要", "原始详情"];
  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const item of items) {
    lines.push(
      [
        item.createdAt,
        auditCategoryLabels[item.category],
        item.actionLabel,
        item.action,
        item.actorName,
        item.actorEmail,
        item.documentTitle || "—",
        item.detailSummary,
        JSON.stringify(item.details),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}
