"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createAttachmentDownloadUrl,
  deleteDocumentAttachment,
  uploadDocumentAttachment,
  type AttachmentDeleteResult,
  type AttachmentDownloadResult,
  type AttachmentMutationResult,
} from "@/lib/attachment-persistence";
import {
  approveDocumentTask,
  rejectDocumentTask,
  returnDocumentTask,
  transferDocumentTask,
} from "@/lib/approval-persistence";
import {
  addDocumentCcRecipients,
  markDocumentCcRead,
  remindDocumentApprovers,
  type AddCcResult,
  type RemindResult,
} from "@/lib/cc-remind";
import { getCurrentSession } from "@/lib/auth";
import { markNotificationRead } from "@/lib/notifications";
import {
  compileFreeFlowToWorkflowGraph,
  normalizePublishConfig,
  type FreeFlowPlanConfig,
} from "@/lib/bpm/free-flow";
import { saveDocumentDraft, submitDocumentDraft, withdrawSubmittedDocument, type DocumentMutationResult } from "@/lib/document-persistence";
import type { DocumentUrgency } from "@/lib/documents";
import { hasPermission } from "@/lib/permissions";
import { isRichTextEmpty, normalizeRichTextForStorage } from "@/lib/rich-text";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formFile(formData: FormData, key: string) {
  const value = formData.get(key);
  return value instanceof File ? value : new File([], "");
}

function formUrgency(formData: FormData): DocumentUrgency {
  const urgency = formValue(formData, "urgency");
  return urgency === "urgent" || urgency === "critical" ? urgency : "normal";
}

async function requireProfileId() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  return session.user.id;
}

function revalidateDocumentViews(documentId?: string) {
  revalidatePath("/home");
  revalidatePath("/workbench");
  revalidatePath("/notifications");
  revalidatePath("/documents/drafts");
  revalidatePath("/documents/mine");
  revalidatePath("/documents/cc");
  if (documentId) {
    revalidatePath(`/documents/${documentId}`);
  }
}

function revalidateApprovalViews(documentId?: string) {
  revalidatePath("/tasks/todo");
  revalidatePath("/tasks/done");
  revalidateDocumentViews(documentId);
}

export async function saveDocumentDraftAction(formData: FormData): Promise<DocumentMutationResult> {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "document:create")) {
    return { ok: false, error: "当前账号缺少创建公文权限（document:create）" };
  }
  const profileId = session.user.id;
  const templateKey = formValue(formData, "templateKey");
  const rawFormDataJson = formValue(formData, "formDataJson");
  const rawFreeFlowJson = formValue(formData, "freeFlowPlanJson");
  let parsedFormData: Record<string, unknown> | undefined;
  let customWorkflowGraph: ReturnType<typeof compileFreeFlowToWorkflowGraph> | undefined;
  let publishConfig: ReturnType<typeof normalizePublishConfig> | undefined;

  if (rawFormDataJson) {
    try {
      const candidate = JSON.parse(rawFormDataJson);
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
        parsedFormData = candidate as Record<string, unknown>;
      }
    } catch {
      return { ok: false, error: "业务表单数据格式错误" };
    }
  }

  if (rawFreeFlowJson) {
    try {
      const plan = JSON.parse(rawFreeFlowJson) as FreeFlowPlanConfig;
      const normalizedPublish = normalizePublishConfig(plan?.publishConfig);
      customWorkflowGraph = compileFreeFlowToWorkflowGraph({
        steps: Array.isArray(plan?.steps) ? plan.steps : [],
        enableCc: Boolean(plan?.enableCc),
        ccRecipientIds: Array.isArray(plan?.ccRecipientIds) ? plan.ccRecipientIds : [],
        publishConfig: normalizedPublish,
      });
      publishConfig = normalizedPublish;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "自由流程编排配置无效",
      };
    }
  }

  const rawBody = formValue(formData, "body");
  const normalizedBody = normalizeRichTextForStorage(rawBody);
  if (rawBody && isRichTextEmpty(normalizedBody)) {
    return { ok: false, error: "公文正文不能为空" };
  }

  const payload = {
    documentId: formValue(formData, "documentId") || null,
    title: formValue(formData, "title"),
    body: normalizedBody,
    urgency: formUrgency(formData),
    ...(templateKey && templateKey !== "general_document" ? { templateKey } : {}),
    ...(parsedFormData && Object.keys(parsedFormData).length > 0 ? { formData: parsedFormData } : {}),
    ...(customWorkflowGraph ? { customWorkflowGraph } : {}),
    ...(publishConfig ? { publishConfig } : {}),
  };

  const result = await saveDocumentDraft(await createSupabaseServerClient(), profileId, payload);

  if (result.ok) {
    revalidateDocumentViews(result.documentId);
  }
  return result;
}

export async function submitDocumentDraftAction(formData: FormData): Promise<DocumentMutationResult> {
  const profileId = await requireProfileId();
  const result = await submitDocumentDraft(await createSupabaseServerClient(), profileId, formValue(formData, "documentId"));

  if (result.ok) {
    revalidateDocumentViews(result.documentId);
  }
  return result;
}

export async function withdrawSubmittedDocumentAction(formData: FormData): Promise<DocumentMutationResult> {
  const profileId = await requireProfileId();
  const result = await withdrawSubmittedDocument(await createSupabaseServerClient(), profileId, formValue(formData, "documentId"));

  if (result.ok) {
    revalidateDocumentViews(result.documentId);
  }
  return result;
}

export async function approveDocumentTaskAction(formData: FormData): Promise<DocumentMutationResult> {
  const profileId = await requireProfileId();
  const comment = formValue(formData, "comment");
  const result = comment
    ? await approveDocumentTask(await createSupabaseServerClient(), profileId, formValue(formData, "taskId"), comment)
    : await approveDocumentTask(await createSupabaseServerClient(), profileId, formValue(formData, "taskId"));

  if (result.ok) {
    revalidateApprovalViews(result.documentId);
  }
  return result;
}

export async function rejectDocumentTaskAction(formData: FormData): Promise<DocumentMutationResult> {
  const profileId = await requireProfileId();
  const result = await rejectDocumentTask(await createSupabaseServerClient(), profileId, formValue(formData, "taskId"), formValue(formData, "comment"));

  if (result.ok) {
    revalidateApprovalViews(result.documentId);
  }
  return result;
}

export async function transferDocumentTaskAction(formData: FormData): Promise<DocumentMutationResult> {
  const profileId = await requireProfileId();
  const result = await transferDocumentTask(
    await createSupabaseServerClient(),
    profileId,
    formValue(formData, "taskId"),
    formValue(formData, "newAssigneeId"),
    formValue(formData, "comment"),
  );

  if (result.ok) {
    revalidateApprovalViews(result.documentId);
  }
  return result;
}

export async function returnDocumentTaskAction(formData: FormData): Promise<DocumentMutationResult> {
  const profileId = await requireProfileId();
  const targetNodeId = formValue(formData, "targetNodeId") || "start";
  const comment = formValue(formData, "comment");
  const result = await returnDocumentTask(
    await createSupabaseServerClient(),
    profileId,
    formValue(formData, "taskId"),
    targetNodeId,
    comment,
  );

  if (result.ok) {
    revalidateApprovalViews(result.documentId);
  }
  return result;
}

export async function uploadDocumentAttachmentAction(formData: FormData): Promise<AttachmentMutationResult> {
  const profileId = await requireProfileId();
  const result = await uploadDocumentAttachment(await createSupabaseServerClient(), profileId, formValue(formData, "documentId"), formFile(formData, "file"));

  if (result.ok) {
    revalidatePath(`/documents/${result.documentId}`);
  }
  return result;
}

export async function createAttachmentDownloadUrlAction(formData: FormData): Promise<AttachmentDownloadResult> {
  const profileId = await requireProfileId();
  return createAttachmentDownloadUrl(await createSupabaseServerClient(), profileId, formValue(formData, "attachmentId"));
}

export async function deleteDocumentAttachmentAction(formData: FormData): Promise<AttachmentDeleteResult> {
  const profileId = await requireProfileId();
  const result = await deleteDocumentAttachment(await createSupabaseServerClient(), profileId, formValue(formData, "attachmentId"));

  if (result.ok) {
    revalidatePath(`/documents/${result.documentId}`);
  }
  return result;
}

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const profileId = await requireProfileId();
  const notificationId = formValue(formData, "notificationId");
  if (!notificationId) {
    return;
  }
  await markNotificationRead(await createSupabaseServerClient(), notificationId, profileId);
  revalidatePath("/notifications");
  revalidatePath("/workbench");
}

export async function addDocumentCcAction(formData: FormData): Promise<AddCcResult> {
  const profileId = await requireProfileId();
  const documentId = formValue(formData, "documentId");
  const recipientIds = formData
    .getAll("recipientIds")
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  const result = await addDocumentCcRecipients(
    await createSupabaseServerClient(),
    profileId,
    documentId,
    recipientIds,
  );

  if (result.ok) {
    revalidateDocumentViews(documentId);
  }
  return result;
}

export async function markDocumentCcReadAction(formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const profileId = await requireProfileId();
  const documentId = formValue(formData, "documentId");
  const result = await markDocumentCcRead(await createSupabaseServerClient(), profileId, documentId);

  if (result.ok) {
    revalidateDocumentViews(documentId);
  }
  return result;
}

export async function remindDocumentAction(formData: FormData): Promise<RemindResult> {
  const profileId = await requireProfileId();
  const documentId = formValue(formData, "documentId");
  const message = formValue(formData, "message");
  const result = await remindDocumentApprovers(
    await createSupabaseServerClient(),
    profileId,
    documentId,
    message,
  );

  if (result.ok) {
    revalidateDocumentViews(documentId);
  }
  return result;
}
