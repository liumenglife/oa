import {
  publishCategoryLabels,
  publishScopeLabels,
  type PublishCategory,
  type PublishScopeType,
} from "@/lib/bpm/free-flow";
import { normalizeSealSnapshot, type SealSnapshot } from "@/lib/seals";

export type PublishedArticleStatus = "published" | "unpublished";

export type PublishedArticleSummary = {
  id: string;
  documentId: string | null;
  title: string;
  docNumber: string;
  category: PublishCategory;
  summary: string;
  coverImageUrl: string;
  scopeType: PublishScopeType;
  scopeDepartmentIds: string[];
  isPinned: boolean;
  status: PublishedArticleStatus;
  publishedByName: string;
  sourceDepartmentName: string;
  headerOrgName: string;
  recipientOrg: string;
  signOrgName: string;
  issueDate: string;
  printOrgName: string;
  sealId?: string | null;
  sealSnapshot?: SealSnapshot | null;
  sealedAt?: string;
  sealedByName?: string;
  viewCount: number;
  publishedAt: string;
};

export type PublishedArticleAttachment = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
};

export type PublishedArticleDetail = PublishedArticleSummary & {
  body: string;
  attachments: PublishedArticleAttachment[];
  canOpenInternalDocument: boolean;
};

type ArticleRow = {
  id: string;
  document_id: string | null;
  title: string;
  doc_number: string | null;
  category: PublishCategory;
  summary: string | null;
  body?: string | null;
  cover_image_url: string | null;
  scope_type: PublishScopeType;
  scope_department_ids: string[] | null;
  is_pinned: boolean;
  status: PublishedArticleStatus;
  published_by_name: string | null;
  source_department_name: string | null;
  header_org_name?: string | null;
  recipient_org?: string | null;
  sign_org_name?: string | null;
  issue_date?: string | null;
  print_org_name?: string | null;
  seal_id?: string | null;
  seal_snapshot?: unknown;
  sealed_at?: string | null;
  sealed_by_name?: string | null;
  view_count: number | null;
  published_at: string;
};

type AttachmentRow = {
  id: string;
  file_name: string;
  content_type: string | null;
  size_bytes: number | null;
};

type QueryLike = {
  select: (columns?: string) => QueryLike;
  eq: (column: string, value: string) => QueryLike;
  order: (column: string, options?: { ascending?: boolean }) => QueryLike;
  limit: (count: number) => QueryLike;
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
} & PromiseLike<{ data: unknown; error: unknown }>;

export type PortalClient = {
  from: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

const ARTICLE_SUMMARY_COLUMNS =
  "id,document_id,title,doc_number,category,summary,cover_image_url,scope_type,scope_department_ids,is_pinned,status,published_by_name,source_department_name,header_org_name,recipient_org,sign_org_name,issue_date,print_org_name,seal_id,seal_snapshot,sealed_at,sealed_by_name,view_count,published_at";

function query(client: PortalClient, table: string): QueryLike {
  return client.from(table) as QueryLike;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "门户发文操作失败";
}

function formatDate(value: string | null | undefined) {
  return value ? value.replace("T", " ").slice(0, 16) : "";
}

export function formatChineseIssueDate(date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value ?? String(date.getFullYear());
    const m = parts.find((p) => p.type === "month")?.value ?? String(date.getMonth() + 1);
    const d = parts.find((p) => p.type === "day")?.value ?? String(date.getDate());
    return `${y}年${Number(m)}月${Number(d)}日`;
  } catch {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }
}

export function resolveRedHeaderDefaults(
  departments: Array<{ name: string; parentId?: string | null; orgType?: string }>,
  sourceDepartmentName?: string,
) {
  const rootCompany =
    departments.find((d) => d.orgType === "company" && !d.parentId) ??
    departments.find((d) => d.orgType === "company") ??
    departments.find((d) => !d.parentId) ??
    departments[0];

  const headerOrgName = rootCompany?.name?.trim() || sourceDepartmentName?.trim() || "企业文件";
  const deptName = sourceDepartmentName?.trim() || "";
  const signOrgName =
    deptName && deptName !== headerOrgName ? `${headerOrgName}${deptName}` : deptName || headerOrgName;
  const issueDate = formatChineseIssueDate();
  const printOrgName = `${signOrgName}办公室`;

  return {
    headerOrgName,
    signOrgName,
    issueDate,
    printOrgName,
  };
}

function mapSummary(row: ArticleRow): PublishedArticleSummary {
  const publishedAt = formatDate(row.published_at);
  const fallbackIssueDate = publishedAt
    ? `${Number(publishedAt.slice(0, 4))}年${Number(publishedAt.slice(5, 7))}月${Number(publishedAt.slice(8, 10))}日`
    : formatChineseIssueDate();
  const headerOrgName = row.header_org_name?.trim() || "企业文件";
  const signOrgName =
    row.sign_org_name?.trim() || row.source_department_name?.trim() || headerOrgName;
  const issueDate = row.issue_date?.trim() || fallbackIssueDate;
  const printOrgName = row.print_org_name?.trim() || `${signOrgName}办公室`;

  return {
    id: row.id,
    documentId: row.document_id ?? null,
    title: row.title,
    docNumber: row.doc_number ?? "",
    category: row.category ?? "notice",
    summary: row.summary ?? "",
    coverImageUrl: row.cover_image_url ?? "",
    scopeType: row.scope_type === "departments" ? "departments" : "all",
    scopeDepartmentIds: Array.isArray(row.scope_department_ids) ? row.scope_department_ids : [],
    isPinned: Boolean(row.is_pinned),
    status: row.status === "unpublished" ? "unpublished" : "published",
    publishedByName: row.published_by_name ?? "OA 管理员",
    sourceDepartmentName: row.source_department_name ?? "",
    headerOrgName,
    recipientOrg: row.recipient_org?.trim() ?? "",
    signOrgName,
    issueDate,
    printOrgName,
    sealId: row.seal_id ?? null,
    sealSnapshot: normalizeSealSnapshot(row.seal_snapshot),
    sealedAt: formatDate(row.sealed_at),
    sealedByName: row.sealed_by_name?.trim() ?? "",
    viewCount: typeof row.view_count === "number" ? row.view_count : 0,
    publishedAt,
  };
}

export async function listPublishedArticles(
  client: PortalClient,
  options?: {
    category?: PublishCategory | "all";
    includeUnpublished?: boolean;
    limit?: number;
  },
): Promise<PublishedArticleSummary[]> {
  let req = query(client, "published_articles").select(ARTICLE_SUMMARY_COLUMNS);

  if (!options?.includeUnpublished) {
    req = req.eq("status", "published");
  }
  if (options?.category && options.category !== "all") {
    req = req.eq("category", options.category);
  }
  req = req.order("is_pinned", { ascending: false }).order("published_at", { ascending: false });
  if (options?.limit) {
    req = req.limit(options.limit);
  }

  const { data, error } = await req;
  if (error) {
    throw new Error(errorMessage(error));
  }
  return ((data as ArticleRow[] | null) ?? []).map(mapSummary);
}

export async function getPublishedArticleByDocumentId(
  client: PortalClient,
  documentId: string,
): Promise<PublishedArticleSummary | null> {
  const { data, error } = await query(client, "published_articles")
    .select(ARTICLE_SUMMARY_COLUMNS)
    .eq("document_id", documentId)
    .maybeSingle();

  if (error) {
    return null;
  }
  return data ? mapSummary(data as ArticleRow) : null;
}

export async function getPublishedArticleDetail(
  client: PortalClient,
  articleId: string,
  actorProfileId?: string,
): Promise<PublishedArticleDetail | null> {
  const { data, error } = await query(client, "published_articles")
    .select(`${ARTICLE_SUMMARY_COLUMNS},body`)
    .eq("id", articleId)
    .maybeSingle();

  if (error) {
    throw new Error(errorMessage(error));
  }
  if (!data) {
    return null;
  }

  const row = data as ArticleRow;
  const summary = mapSummary(row);

  if (actorProfileId && summary.status === "published") {
    await client.rpc?.("record_article_view", {
      actor_profile_id: actorProfileId,
      target_article_id: summary.id,
    });
  }

  let attachments: PublishedArticleAttachment[] = [];
  let canOpenInternalDocument = false;

  if (summary.documentId) {
    const [attRes, internalDocRes] = await Promise.all([
      query(client, "attachments")
        .select("id,file_name,content_type,size_bytes")
        .eq("document_id", summary.documentId)
        .order("created_at", { ascending: true }),
      query(client, "documents")
        .select("id")
        .eq("id", summary.documentId)
        .maybeSingle(),
    ]);

    if (!attRes.error && Array.isArray(attRes.data)) {
      attachments = (attRes.data as AttachmentRow[]).map((a) => ({
        id: a.id,
        fileName: a.file_name,
        contentType: a.content_type ?? "application/octet-stream",
        sizeBytes: typeof a.size_bytes === "number" ? a.size_bytes : 0,
      }));
    }
    canOpenInternalDocument = Boolean(!internalDocRes.error && internalDocRes.data);
  }

  return {
    ...summary,
    body: row.body ?? "",
    attachments,
    canOpenInternalDocument,
  };
}

export { publishCategoryLabels, publishScopeLabels };
