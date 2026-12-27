export type SealType = "official" | "dedicated" | "personal";

export const sealTypeLabels: Record<SealType, string> = {
  official: "机构/部门公章",
  dedicated: "业务专用章",
  personal: "个人审核方章",
};

export type SealSnapshot = {
  id: string;
  name: string;
  sealType: SealType;
  topText: string;
  centerText: string;
  bottomCode: string;
  color: string;
  sizeMm: number;
};

export type OrgSealItem = SealSnapshot & {
  departmentId: string | null;
  departmentName: string;
  authorizedProfileIds: string[];
  isActive: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type SealUsageItem = {
  id: string;
  sealId: string;
  documentId: string | null;
  articleId: string | null;
  documentTitle: string;
  articleTitle: string;
  sealSnapshot: SealSnapshot;
  appliedBy: string;
  appliedByName: string;
  reason: string;
  status: "applied" | "revoked";
  appliedAt: string;
  revokedAt: string | null;
};

export type SealArcCharPlacement = {
  char: string;
  x: number;
  y: number;
  angleDeg: number;
};

export type BatchDepartmentSealDraft = {
  departmentId: string;
  departmentName: string;
  name: string;
  sealType: SealType;
  topText: string;
  centerText: string;
  bottomCode: string;
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeSealColor(color: string | undefined): string {
  const trimmed = color?.trim() || "";
  return HEX_COLOR_RE.test(trimmed) ? trimmed : "#d91c1c";
}

export function normalizeSealSizeMm(size: number | string | undefined): number {
  const parsed = typeof size === "number" ? size : Number.parseInt(String(size ?? "42"), 10);
  if (!Number.isFinite(parsed)) return 42;
  return Math.min(Math.max(Math.round(parsed), 20), 60);
}

/**
 * 纯函数计算圆形印章上半圆弧形环排文字的逐字极坐标与切线旋转角（SVG 200x200 坐标系）。
 */
export function computeCircularSealTopChars(
  topText: string,
  radius = 66,
  cx = 100,
  cy = 100,
): { chars: SealArcCharPlacement[]; fontSize: number } {
  const chars = Array.from(topText.trim());
  const n = chars.length;
  if (n === 0) {
    return { chars: [], fontSize: 20 };
  }

  let fontSize = 21;
  if (n >= 16) fontSize = 14;
  else if (n >= 13) fontSize = 15.5;
  else if (n >= 10) fontSize = 17.5;
  else if (n >= 7) fontSize = 19.5;

  const totalArcDeg =
    n === 1 ? 0 : Math.min(224, Math.max(88, (n - 1) * (n <= 6 ? 26 : n <= 11 ? 20 : 14.5)));
  const startDeg = -totalArcDeg / 2;
  const stepDeg = n === 1 ? 0 : totalArcDeg / (n - 1);

  const placements: SealArcCharPlacement[] = chars.map((char, index) => {
    const angleDeg = startDeg + index * stepDeg;
    const rad = (angleDeg * Math.PI) / 180;
    const x = Number((cx + radius * Math.sin(rad)).toFixed(2));
    const y = Number((cy - radius * Math.cos(rad)).toFixed(2));
    return { char, x, y, angleDeg: Number(angleDeg.toFixed(2)) };
  });

  return { chars: placements, fontSize };
}

/**
 * 根据组织架构树中的公司/部门节点自动推导标准印章文案与编号。
 */
export function buildBatchDepartmentSealDrafts(
  departments: Array<{
    id: string;
    name: string;
    parentId: string | null;
    orgType?: "company" | "department";
  }>,
  existingSeals: Array<{ departmentId: string | null; name: string }> = [],
): BatchDepartmentSealDraft[] {
  const rootCompany =
    departments.find((d) => d.orgType === "company" && !d.parentId) ??
    departments.find((d) => d.orgType === "company") ??
    departments.find((d) => !d.parentId) ??
    departments[0];
  const rootName = rootCompany?.name?.trim() || "企业集团";

  const existingDeptIds = new Set(
    existingSeals.map((s) => s.departmentId).filter((id): id is string => Boolean(id)),
  );
  const existingNames = new Set(existingSeals.map((s) => s.name.trim()));

  const drafts: BatchDepartmentSealDraft[] = [];
  let seq = existingSeals.length + 1;

  for (const dept of departments) {
    if (existingDeptIds.has(dept.id)) {
      continue;
    }
    const isCompany = dept.orgType === "company" || dept.id === rootCompany?.id;
    const topText = isCompany ? dept.name.trim() : rootName;
    const centerText = isCompany ? "" : dept.name.trim();
    const name = isCompany ? `${dept.name.trim()}公章` : `${rootName}${dept.name.trim()}章`;
    if (existingNames.has(name)) {
      continue;
    }
    drafts.push({
      departmentId: dept.id,
      departmentName: dept.name.trim(),
      name,
      sealType: "official",
      topText,
      centerText,
      bottomCode: `OA-SEAL-${String(seq).padStart(4, "0")}`,
    });
    seq += 1;
  }

  return drafts;
}

export function normalizeSealSnapshot(raw: unknown): SealSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const topText = typeof obj.topText === "string" ? obj.topText.trim() : "";
  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  if (!topText && !name) {
    return null;
  }
  const rawType = obj.sealType;
  const sealType: SealType =
    rawType === "dedicated" || rawType === "personal" ? rawType : "official";
  return {
    id: typeof obj.id === "string" ? obj.id : "",
    name: name || topText,
    sealType,
    topText: topText || name,
    centerText: typeof obj.centerText === "string" ? obj.centerText.trim() : "",
    bottomCode: typeof obj.bottomCode === "string" ? obj.bottomCode.trim() : "",
    color: normalizeSealColor(typeof obj.color === "string" ? obj.color : undefined),
    sizeMm: normalizeSealSizeMm(typeof obj.sizeMm === "number" ? obj.sizeMm : 42),
  };
}

export function canSubjectUseSeal(
  seal: Pick<OrgSealItem, "isActive" | "authorizedProfileIds">,
  subject: {
    id: string;
    role: "employee" | "manager" | "admin";
    permissions?: string[];
  },
): boolean {
  if (!seal.isActive) return false;
  if (subject.role === "admin") return true;
  if (subject.permissions?.includes("admin:manage_seals")) return true;
  if (seal.authorizedProfileIds.includes(subject.id)) return true;
  if (seal.authorizedProfileIds.length === 0 && subject.permissions?.includes("seal:apply")) {
    return true;
  }
  return false;
}

type RawSealRow = {
  id: string;
  name: string;
  department_id: string | null;
  seal_type: SealType;
  top_text: string;
  center_text: string | null;
  bottom_code: string | null;
  color: string | null;
  size_mm: number | null;
  authorized_profile_ids: string[] | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  departments?: { name?: string } | { name?: string }[] | null;
};

type RawSealUsageRow = {
  id: string;
  seal_id: string;
  document_id: string | null;
  article_id: string | null;
  seal_snapshot: unknown;
  applied_by: string;
  applied_by_name: string;
  reason: string | null;
  status: "applied" | "revoked";
  applied_at: string;
  revoked_at: string | null;
  documents?: { title?: string } | { title?: string }[] | null;
  published_articles?: { title?: string } | { title?: string }[] | null;
};

type QueryLike = {
  select: (columns: string) => QueryLike;
  eq: (column: string, value: unknown) => QueryLike;
  order: (column: string, options?: { ascending?: boolean }) => QueryLike;
  limit: (count: number) => QueryLike;
} & PromiseLike<{ data: unknown; error: unknown }>;

export type SealQueryClient = {
  from: (table: string) => unknown;
};

function formatTime(value: string | null | undefined): string {
  return value ? value.replace("T", " ").slice(0, 16) : "";
}

function errorMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return "印章查询失败";
}

export async function listOrgSeals(
  client: SealQueryClient,
  options?: { onlyActive?: boolean },
): Promise<OrgSealItem[]> {
  let req = (client.from("org_seals") as QueryLike).select(
    "id,name,department_id,seal_type,top_text,center_text,bottom_code,color,size_mm,authorized_profile_ids,is_active,created_at,updated_at,departments(name)",
  );
  if (options?.onlyActive) {
    req = req.eq("is_active", true);
  }
  const { data, error } = await req.order("created_at", { ascending: false });
  if (error) {
    throw new Error(errorMessage(error));
  }

  const sealRows = (data as RawSealRow[] | null) ?? [];

  // 统计每枚印章的生效用印次数
  const countMap = new Map<string, number>();
  try {
    const usageRes = await (client.from("seal_usages") as QueryLike)
      .select("seal_id,status")
      .eq("status", "applied");
    if (!usageRes.error && Array.isArray(usageRes.data)) {
      for (const row of usageRes.data as Array<{ seal_id?: string }>) {
        if (row.seal_id) {
          countMap.set(row.seal_id, (countMap.get(row.seal_id) ?? 0) + 1);
        }
      }
    }
  } catch {
    // 忽略统计降级
  }

  return sealRows.map((row) => {
    const dept = Array.isArray(row.departments) ? row.departments[0] : row.departments;
    return {
      id: row.id,
      name: row.name,
      departmentId: row.department_id,
      departmentName: dept?.name?.trim() || "全集团 / 通用",
      sealType:
        row.seal_type === "dedicated" || row.seal_type === "personal"
          ? row.seal_type
          : "official",
      topText: row.top_text,
      centerText: row.center_text ?? "",
      bottomCode: row.bottom_code ?? "",
      color: normalizeSealColor(row.color ?? undefined),
      sizeMm: normalizeSealSizeMm(row.size_mm ?? 42),
      authorizedProfileIds: Array.isArray(row.authorized_profile_ids)
        ? row.authorized_profile_ids
        : [],
      isActive: Boolean(row.is_active),
      usageCount: countMap.get(row.id) ?? 0,
      createdAt: formatTime(row.created_at),
      updatedAt: formatTime(row.updated_at),
    };
  });
}

function mapSealUsageRow(row: RawSealUsageRow): SealUsageItem {
  const doc = Array.isArray(row.documents) ? row.documents[0] : row.documents;
  const article = Array.isArray(row.published_articles)
    ? row.published_articles[0]
    : row.published_articles;
  const snapshot = normalizeSealSnapshot(row.seal_snapshot) ?? {
    id: row.seal_id,
    name: "电子印章",
    sealType: "official",
    topText: "企业印章",
    centerText: "",
    bottomCode: "",
    color: "#d91c1c",
    sizeMm: 42,
  };

  return {
    id: row.id,
    sealId: row.seal_id,
    documentId: row.document_id,
    articleId: row.article_id,
    documentTitle: doc?.title?.trim() || "",
    articleTitle: article?.title?.trim() || "",
    sealSnapshot: snapshot,
    appliedBy: row.applied_by,
    appliedByName: row.applied_by_name,
    reason: row.reason ?? "",
    status: row.status === "revoked" ? "revoked" : "applied",
    appliedAt: formatTime(row.applied_at),
    revokedAt: row.revoked_at ? formatTime(row.revoked_at) : null,
  };
}

export async function listSealUsages(
  client: SealQueryClient,
  options?: { documentId?: string; sealId?: string; limit?: number },
): Promise<SealUsageItem[]> {
  let req = (client.from("seal_usages") as QueryLike).select(
    "id,seal_id,document_id,article_id,seal_snapshot,applied_by,applied_by_name,reason,status,applied_at,revoked_at,documents(title),published_articles(title)",
  );
  if (options?.documentId) {
    req = req.eq("document_id", options.documentId);
  }
  if (options?.sealId) {
    req = req.eq("seal_id", options.sealId);
  }
  req = req.order("applied_at", { ascending: false });
  if (options?.limit) {
    req = req.limit(options.limit);
  }

  const { data, error } = await req;
  if (error) {
    return [];
  }
  return ((data as RawSealUsageRow[] | null) ?? []).map(mapSealUsageRow);
}
