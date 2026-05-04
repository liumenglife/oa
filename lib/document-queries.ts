import { documentStatusLabels, type DocumentStatus } from "@/lib/approval";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";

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

export type DocumentDetail = DocumentListItem & {
  attachments: string[];
  history: {
    actor: string;
    action: string;
    comment: string;
    actedAt: string;
  }[];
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
  profiles?: { name?: string } | { name?: string }[] | null;
};

type ApprovalTaskRow = {
  step_key: string;
  task_status: string;
  decision: string | null;
  comment: string | null;
  acted_at: string | null;
  profiles?: { name?: string } | { name?: string }[] | null;
};

type AttachmentRow = {
  file_name: string;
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

function listItem(row: DocumentRow): DocumentListItem {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    urgency: row.urgency,
    status: row.status,
    creatorName: profileName(row),
    currentStep: row.current_step ?? documentStatusLabels[row.status],
    updatedAt: formatDate(row.updated_at),
    canSubmit: row.status === "draft" || row.status === "withdrawn",
    canWithdraw: row.status === "in_department_review",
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

  return rows.map(listItem);
}

export async function listMyDocuments(client: DocumentQueryClient, profileId: string) {
  const rows = await readRows<DocumentRow>(
    query(client.from("documents"))
      .select("id,title,body,urgency,status,current_step,updated_at,creator_id,profiles(name)")
      .eq("creator_id", profileId)
      .order("updated_at", { ascending: false }),
  );

  return rows.map(listItem);
}

export async function getDocumentDetail(client: DocumentQueryClient, documentId: string): Promise<DocumentDetail | null> {
  const result = await query(client.from("documents"))
    .select("id,title,body,urgency,status,current_step,updated_at,creator_id,profiles(name)")
    .eq("id", documentId)
    .maybeSingle();

  if (result.error) {
    throw new Error(errorMessage(result.error));
  }
  if (!result.data) {
    return null;
  }

  const [attachments, tasks] = await Promise.all([
    readRows<AttachmentRow>(query(client.from("attachments")).select("file_name").eq("document_id", documentId).order("created_at", { ascending: true })),
    readRows<ApprovalTaskRow>(query(client.from("approval_tasks")).select("step_key,task_status,decision,comment,acted_at,profiles(name)").eq("document_id", documentId).order("created_at", { ascending: true })),
  ]);

  return {
    ...listItem(result.data as DocumentRow),
    attachments: attachments.map((attachment) => attachment.file_name),
    history: tasks.map((task) => ({
      actor: profileName(task),
      action: task.decision ?? task.task_status,
      comment: task.comment ?? "",
      actedAt: formatDate(task.acted_at),
    })),
  };
}

export function documentUrgencyLabel(urgency: DocumentUrgency) {
  return urgencyLabels[urgency] ?? urgencyLabels.normal;
}
