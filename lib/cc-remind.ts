import { documentStatusLabels, type DocumentStatus } from "@/lib/approval";
import type { DocumentUrgency } from "@/lib/documents";

export type CcDocumentItem = {
  id: string;
  documentId: string;
  title: string;
  urgency: DocumentUrgency;
  status: DocumentStatus;
  currentStep: string;
  creatorName: string;
  source: "workflow" | "manual";
  read: boolean;
  createdAt: string;
};

export type DocumentCcSummary = {
  total: number;
  unread: number;
};

export type AddCcResult = { ok: true; addedCount: number } | { ok: false; error: string };
export type RemindResult =
  | { ok: true; remindedCount: number; nextAvailableAt: string }
  | { ok: false; error: string };

type QueryLike = {
  select: (columns?: string, options?: { count?: "exact"; head?: boolean }) => QueryLike;
  eq: (column: string, value: string) => QueryLike;
  is: (column: string, value: null) => QueryLike;
  order: (column: string, options?: { ascending?: boolean }) => QueryLike;
} & PromiseLike<{ data?: unknown; count?: number | null; error: unknown }>;

export type CcRemindClient = {
  from?: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

type CcJoinRow = {
  id: string;
  document_id: string;
  source: "workflow" | "manual";
  read_at: string | null;
  created_at: string;
  documents?: {
    id?: string;
    title?: string;
    urgency?: DocumentUrgency;
    status?: DocumentStatus;
    current_step?: string | null;
    profiles?: { name?: string } | { name?: string }[] | null;
  } | null;
};

function query(client: CcRemindClient, table: string): QueryLike {
  return client.from!(table) as QueryLike;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "操作失败";
}

function formatDate(value: string | null | undefined) {
  return value ? value.replace("T", " ").slice(0, 16) : "";
}

function profileName(profiles?: { name?: string } | { name?: string }[] | null) {
  const row = Array.isArray(profiles) ? profiles[0] : profiles;
  return row?.name ?? "未知用户";
}

export async function listCcDocuments(
  client: CcRemindClient,
  profileId: string,
): Promise<CcDocumentItem[]> {
  if (!profileId || !client.from) {
    return [];
  }

  const { data, error } = await query(client, "document_cc_recipients")
    .select(
      "id,document_id,source,read_at,created_at,documents!document_cc_recipients_document_id_fkey(id,title,urgency,status,current_step,profiles(name))",
    )
    .eq("recipient_id", profileId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(errorMessage(error));
  }

  const rows = (data as CcJoinRow[] | null) ?? [];
  const deduped = new Map<string, CcDocumentItem>();

  for (const row of rows) {
    const doc = row.documents;
    if (!doc || !doc.status || doc.status === "draft" || doc.status === "withdrawn") {
      continue;
    }
    const docId = doc.id ?? row.document_id;
    if (deduped.has(docId)) {
      continue;
    }
    deduped.set(docId, {
      id: row.id,
      documentId: docId,
      title: doc.title ?? "未命名公文",
      urgency: doc.urgency ?? "normal",
      status: doc.status,
      currentStep: doc.current_step ?? documentStatusLabels[doc.status],
      creatorName: profileName(doc.profiles),
      source: row.source === "manual" ? "manual" : "workflow",
      read: Boolean(row.read_at),
      createdAt: formatDate(row.created_at),
    });
  }

  return Array.from(deduped.values());
}

export async function getCurrentUserCcSummary(
  client: CcRemindClient,
  profileId: string,
): Promise<DocumentCcSummary> {
  if (!profileId || !client.from) {
    return { total: 0, unread: 0 };
  }

  const items = await listCcDocuments(client, profileId);
  return {
    total: items.length,
    unread: items.filter((item) => !item.read).length,
  };
}

export async function addDocumentCcRecipients(
  client: CcRemindClient,
  actorProfileId: string,
  documentId: string,
  recipientIds: string[],
): Promise<AddCcResult> {
  const uniqueIds = Array.from(new Set(recipientIds.map((id) => id.trim()).filter(Boolean)));
  if (!documentId) {
    return { ok: false, error: "公文不能为空" };
  }
  if (uniqueIds.length === 0) {
    return { ok: false, error: "请至少选择一位抄送人" };
  }

  const result = await client.rpc?.("add_document_cc_recipients", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
    recipient_ids: uniqueIds,
  });

  if (!result || result.error) {
    return { ok: false, error: errorMessage(result?.error ?? "追加抄送失败") };
  }

  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  const addedCount =
    row && typeof row === "object" && "added_count" in row && typeof row.added_count === "number"
      ? row.added_count
      : uniqueIds.length;

  return { ok: true, addedCount };
}

export async function markDocumentCcRead(
  client: CcRemindClient,
  actorProfileId: string,
  documentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!documentId) {
    return { ok: false, error: "公文不能为空" };
  }
  const result = await client.rpc?.("mark_document_cc_read", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
  });

  if (!result || result.error) {
    return { ok: false, error: errorMessage(result?.error ?? "标记已阅失败") };
  }
  return { ok: true };
}

export async function remindDocumentApprovers(
  client: CcRemindClient,
  actorProfileId: string,
  documentId: string,
  message?: string,
): Promise<RemindResult> {
  if (!documentId) {
    return { ok: false, error: "公文不能为空" };
  }

  const result = await client.rpc?.("remind_document_approvers", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
    custom_message: message?.trim() || null,
  });

  if (!result || result.error) {
    return { ok: false, error: errorMessage(result?.error ?? "催办失败") };
  }

  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  const remindedCount =
    row && typeof row === "object" && "reminded_count" in row && typeof row.reminded_count === "number"
      ? row.reminded_count
      : 1;
  const nextAvailableAt =
    row && typeof row === "object" && "next_available_at" in row && typeof row.next_available_at === "string"
      ? formatDate(row.next_available_at)
      : "";

  return { ok: true, remindedCount, nextAvailableAt };
}
