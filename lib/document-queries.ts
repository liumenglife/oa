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

export type DocumentAttachmentItem = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
};

export type DocumentDetail = DocumentListItem & {
  currentTaskId: string | null;
  canApprove: boolean;
  attachments: DocumentAttachmentItem[];
  history: {
    id: string;
    actor: string;
    action: string;
    comment: string;
    actedAt: string;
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
  profiles?: { name?: string } | { name?: string }[] | null;
};

type ApprovalTaskRow = {
  id: string;
  assignee_id: string;
  step_key: string;
  task_status: string;
  decision: string | null;
  comment: string | null;
  acted_at: string | null;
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
    canWithdraw: isCreator && row.status === "in_department_review",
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
    .filter((item) => item.status === "in_department_review" || item.status === "in_final_review");
}

export async function listDoneApprovalTasks(client: DocumentQueryClient, profileId: string) {
  const rows = await readRows<ApprovalTaskListRow>(
    query(client.from("approval_tasks"))
      .select("id,document_id,step_key,task_status,decision,acted_at,documents!approval_tasks_document_id_fkey(id,title,urgency,status,current_step,profiles(name))")
      .eq("assignee_id", profileId)
      .in("task_status", ["approved", "rejected"])
      .order("acted_at", { ascending: false }),
  );

  return rows.map(taskItem);
}

export async function getDocumentDetail(client: DocumentQueryClient, documentId: string, profileId: string): Promise<DocumentDetail | null> {
  const result = await query(client.from("documents"))
    .select("id,title,body,urgency,status,current_step,current_task_id,updated_at,creator_id,profiles(name)")
    .eq("id", documentId)
    .maybeSingle();

  if (result.error) {
    throw new Error(errorMessage(result.error));
  }
  if (!result.data) {
    return null;
  }

  const [attachments, tasks] = await Promise.all([
    readRows<AttachmentRow>(query(client.from("attachments")).select("id,file_name,content_type,size_bytes").eq("document_id", documentId).order("created_at", { ascending: true })),
    readRows<ApprovalTaskRow>(query(client.from("approval_tasks")).select("id,assignee_id,step_key,task_status,decision,comment,acted_at,profiles(name)").eq("document_id", documentId).order("created_at", { ascending: true })),
  ]);
  const currentTaskId = (result.data as DocumentRow).current_task_id ?? null;

  return {
    ...listItem(result.data as DocumentRow, profileId),
    currentTaskId,
    canApprove: tasks.some((task) => task.id === currentTaskId && task.assignee_id === profileId && task.task_status === "pending"),
    attachments: attachments.map((attachment) => ({
      id: attachment.id,
      fileName: attachment.file_name,
      contentType: attachment.content_type ?? "application/octet-stream",
      sizeBytes: typeof attachment.size_bytes === "number" ? attachment.size_bytes : 0,
    })),
    history: tasks.map((task) => ({
      id: task.id,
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

const decisionLabels: Record<string, string> = {
  approved: "已通过",
  rejected: "已驳回",
  pending: "待审批",
  withdrawn: "已撤回",
};

export function approvalDecisionLabel(decision: string) {
  return decisionLabels[decision] ?? decision;
}
