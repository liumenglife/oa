"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { approveDocumentTask, rejectDocumentTask } from "@/lib/approval-persistence";
import { getCurrentSession } from "@/lib/auth";
import { saveDocumentDraft, submitDocumentDraft, withdrawSubmittedDocument, type DocumentMutationResult } from "@/lib/document-persistence";
import type { DocumentUrgency } from "@/lib/documents";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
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
  revalidatePath("/documents/drafts");
  revalidatePath("/documents/mine");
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
  const profileId = await requireProfileId();
  const result = await saveDocumentDraft(await createSupabaseServerClient(), profileId, {
    documentId: formValue(formData, "documentId") || null,
    title: formValue(formData, "title"),
    body: formValue(formData, "body"),
    urgency: formUrgency(formData),
  });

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
  const result = await approveDocumentTask(await createSupabaseServerClient(), profileId, formValue(formData, "taskId"));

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
