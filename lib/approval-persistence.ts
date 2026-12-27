import {
  approveBpmTask,
  rejectBpmTaskToDraft,
  returnBpmTaskToNode,
  transferBpmTask,
} from "@/lib/bpm/runtime";
import { dispatchWorkflowTerminalWebhookIfNeeded } from "@/lib/integrations/webhooks";

export type ApprovalMutationResult = { ok: true; documentId: string } | { ok: false; error: string };

export type ApprovalPersistenceClient = {
  from?: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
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

function documentIdFromRpc(data: unknown) {
  if (Array.isArray(data)) {
    return documentIdFromRpc(data[0]);
  }
  if (typeof data === "string") {
    return data;
  }
  if (typeof data === "object" && data && "saved_document_id" in data && typeof data.saved_document_id === "string") {
    return data.saved_document_id;
  }
  return "";
}

async function callApprovalRpc(client: ApprovalPersistenceClient, fn: string, args: Record<string, unknown>): Promise<ApprovalMutationResult> {
  const result = await client.rpc?.(fn, args);
  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }
  if (result.error) {
    return { ok: false, error: errorMessage(result.error) };
  }

  const documentId = documentIdFromRpc(result.data);
  return documentId ? { ok: true, documentId } : { ok: false, error: "数据库操作失败" };
}

export async function approveDocumentTask(
  client: ApprovalPersistenceClient,
  actorProfileId: string,
  taskId: string,
  comment?: string,
): Promise<ApprovalMutationResult> {
  if (!taskId) {
    return { ok: false, error: "审批任务不能为空" };
  }

  const normalizedComment = comment?.trim() ?? "";
  const bpmResult = await approveBpmTask(client, actorProfileId, taskId, normalizedComment);
  if (!("fallbackLegacy" in bpmResult)) {
    if (bpmResult.ok) {
      await dispatchWorkflowTerminalWebhookIfNeeded(
        bpmResult.documentId,
        "approved",
        actorProfileId,
        normalizedComment,
      );
    }
    return bpmResult;
  }

  const args: Record<string, unknown> = {
    actor_profile_id: actorProfileId,
    task_id: taskId,
  };
  if (normalizedComment) {
    args.comment = normalizedComment;
  }

  const legacyRes = await callApprovalRpc(client, "approve_document_task", args);
  if (legacyRes.ok) {
    await dispatchWorkflowTerminalWebhookIfNeeded(
      legacyRes.documentId,
      "approved",
      actorProfileId,
      normalizedComment,
    );
  }
  return legacyRes;
}

export async function rejectDocumentTask(
  client: ApprovalPersistenceClient,
  actorProfileId: string,
  taskId: string,
  comment: string,
): Promise<ApprovalMutationResult> {
  const normalizedComment = comment.trim();
  if (!taskId) {
    return { ok: false, error: "审批任务不能为空" };
  }
  if (!normalizedComment) {
    return { ok: false, error: "驳回意见不能为空" };
  }

  const bpmResult = await rejectBpmTaskToDraft(client, actorProfileId, taskId, normalizedComment);
  if (!("fallbackLegacy" in bpmResult)) {
    if (bpmResult.ok) {
      await dispatchWorkflowTerminalWebhookIfNeeded(
        bpmResult.documentId,
        "rejected",
        actorProfileId,
        normalizedComment,
      );
    }
    return bpmResult;
  }

  const legacyRes = await callApprovalRpc(client, "reject_document_task", {
    actor_profile_id: actorProfileId,
    task_id: taskId,
    comment: normalizedComment,
  });
  if (legacyRes.ok) {
    await dispatchWorkflowTerminalWebhookIfNeeded(
      legacyRes.documentId,
      "rejected",
      actorProfileId,
      normalizedComment,
    );
  }
  return legacyRes;
}

export async function transferDocumentTask(
  client: ApprovalPersistenceClient,
  actorProfileId: string,
  taskId: string,
  newAssigneeId: string,
  comment?: string,
): Promise<ApprovalMutationResult> {
  if (!taskId) {
    return { ok: false, error: "审批任务不能为空" };
  }
  if (!newAssigneeId) {
    return { ok: false, error: "请选择转办接收人" };
  }

  return transferBpmTask(client, actorProfileId, taskId, newAssigneeId, comment);
}

export async function returnDocumentTask(
  client: ApprovalPersistenceClient,
  actorProfileId: string,
  taskId: string,
  targetNodeId: string,
  comment: string,
): Promise<ApprovalMutationResult> {
  const normalizedComment = comment.trim();
  const normalizedTarget = targetNodeId.trim() || "start";
  if (!taskId) {
    return { ok: false, error: "审批任务不能为空" };
  }
  if (!normalizedComment) {
    return { ok: false, error: "退回意见不能为空" };
  }

  if (normalizedTarget === "start") {
    return rejectDocumentTask(client, actorProfileId, taskId, normalizedComment);
  }

  const result = await returnBpmTaskToNode(
    client,
    actorProfileId,
    taskId,
    normalizedTarget,
    normalizedComment,
  );
  if ("fallbackLegacy" in result) {
    return { ok: false, error: "当前单据仅支持退回起草节点" };
  }
  return result;
}
