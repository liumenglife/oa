import { startBpmWorkflowForDocument, withdrawBpmDocument } from "@/lib/bpm/runtime";
import type { BpmWorkflowGraph } from "@/lib/bpm/types";
import type { DocumentPublishConfig } from "@/lib/bpm/free-flow";
import type { DocumentUrgency } from "@/lib/documents";

export type DocumentMutationResult = { ok: true; documentId: string } | { ok: false; error: string };

export type DocumentPersistenceClient = {
  from?: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

type SaveDraftInput = {
  documentId?: string | null;
  templateKey?: string;
  title: string;
  body?: string;
  urgency?: DocumentUrgency;
  formData?: Record<string, unknown>;
  customWorkflowGraph?: BpmWorkflowGraph | null;
  publishConfig?: DocumentPublishConfig | null;
};

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "数据库操作失败";
}

function documentIdFromRpc(data: unknown, fallbackId?: string | null) {
  if (Array.isArray(data)) {
    return documentIdFromRpc(data[0], fallbackId);
  }
  if (typeof data === "string") {
    return data;
  }
  if (typeof data === "object" && data && "saved_document_id" in data && typeof data.saved_document_id === "string") {
    return data.saved_document_id;
  }
  return fallbackId || "";
}

async function callDocumentRpc(
  client: DocumentPersistenceClient,
  fn: string,
  args: Record<string, unknown>,
  fallbackId?: string | null,
): Promise<DocumentMutationResult> {
  const result = await client.rpc?.(fn, args);
  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }
  if (result.error) {
    return { ok: false, error: errorMessage(result.error) };
  }

  const documentId = documentIdFromRpc(result.data, fallbackId);
  return documentId ? { ok: true, documentId } : { ok: false, error: "数据库操作失败" };
}

export async function saveDocumentDraft(
  client: DocumentPersistenceClient,
  actorProfileId: string,
  input: SaveDraftInput,
): Promise<DocumentMutationResult> {
  const title = input.title.trim();
  if (!title) {
    return { ok: false, error: "公文标题不能为空" };
  }

  const templateKey = input.templateKey?.trim() || "general_document";
  const hasCustomForm = Boolean(input.formData && Object.keys(input.formData).length > 0);
  const hasCustomGraph = Boolean(input.customWorkflowGraph);
  const hasPublishConfig = Boolean(input.publishConfig);
  const useExtendedRpc =
    templateKey !== "general_document" || hasCustomForm || hasCustomGraph || hasPublishConfig;

  if (useExtendedRpc) {
    return callDocumentRpc(
      client,
      "save_document_draft_with_form",
      {
        actor_profile_id: actorProfileId,
        body: input.body ?? "",
        custom_workflow_graph: input.customWorkflowGraph ?? null,
        form_data: input.formData ?? {},
        publish_config: input.publishConfig ?? {},
        target_document_id: input.documentId || null,
        template_key: templateKey,
        title,
        urgency: input.urgency ?? "normal",
      },
      input.documentId,
    );
  }

  return callDocumentRpc(client, "save_document_draft", {
    actor_profile_id: actorProfileId,
    body: input.body ?? "",
    target_document_id: input.documentId || null,
    template_key: "general_document",
    title,
    urgency: input.urgency ?? "normal",
  }, input.documentId);
}

export async function submitDocumentDraft(
  client: DocumentPersistenceClient,
  actorProfileId: string,
  documentId: string,
): Promise<DocumentMutationResult> {
  if (!documentId) {
    return { ok: false, error: "公文不能为空" };
  }

  const bpmResult = await startBpmWorkflowForDocument(client, actorProfileId, documentId);
  if (!("fallbackLegacy" in bpmResult)) {
    return bpmResult;
  }

  return callDocumentRpc(client, "submit_document_draft", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
  }, documentId);
}

export async function withdrawSubmittedDocument(
  client: DocumentPersistenceClient,
  actorProfileId: string,
  documentId: string,
): Promise<DocumentMutationResult> {
  if (!documentId) {
    return { ok: false, error: "公文不能为空" };
  }

  const bpmResult = await withdrawBpmDocument(client, actorProfileId, documentId);
  if (!("fallbackLegacy" in bpmResult)) {
    return bpmResult;
  }

  return callDocumentRpc(client, "withdraw_submitted_document", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
  }, documentId);
}
