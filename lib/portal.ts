import {
  publishCategoryLabels,
  publishScopeLabels,
  type PublishCategory,
  type PublishScopeType,
} from "@/lib/bpm/free-flow";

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

function mapSummary(row: ArticleRow): PublishedArticleSummary {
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
    viewCount: typeof row.view_count === "number" ? row.view_count : 0,
    publishedAt: formatDate(row.published_at),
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
  let req = query(client, "published_articles").select(
    "id,document_id,title,doc_number,category,summary,cover_image_url,scope_type,scope_department_ids,is_pinned,status,published_by_name,source_department_name,view_count,published_at",
  );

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
    .select(
      "id,document_id,title,doc_number,category,summary,cover_image_url,scope_type,scope_department_ids,is_pinned,status,published_by_name,source_department_name,view_count,published_at",
    )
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
    .select(
      "id,document_id,title,doc_number,category,summary,body,cover_image_url,scope_type,scope_department_ids,is_pinned,status,published_by_name,source_department_name,view_count,published_at",
    )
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
