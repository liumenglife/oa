import { randomUUID } from "node:crypto";
import { startWorkflow } from "@/lib/bpm/engine";
import {
  compileFreeFlowToWorkflowGraph,
  createDefaultPublishConfig,
  type FreeFlowApprovalStep,
} from "@/lib/bpm/free-flow";
import type { BpmApprovalMode, BpmWorkflowGraph, OrgDirectorySnapshot } from "@/lib/bpm/types";
import type { DocumentUrgency } from "@/lib/documents";
import type { ServiceSupabaseLike } from "@/lib/integrations/auth";
import { sha256Json } from "@/lib/integrations/crypto";
import { loadOrgDirectoryAsService } from "@/lib/integrations/directory";
import type { ExternalApiClientRecord } from "@/lib/integrations/types";
import { isRichTextEmpty, normalizeRichTextForStorage } from "@/lib/rich-text";

const ATTACHMENT_BUCKET = "oa-attachments";
const MAX_ATTACHMENT_SIZE_BYTES = 100 * 1024 * 1024;
const MAX_EXTERNAL_ATTACHMENTS = 10;
const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
  "text/plain",
]);

export type ExternalApprovalStepInput = {
  name: string;
  approvalMode?: BpmApprovalMode;
  assigneeIds?: string[];
  assigneeEmails?: string[];
};

export type ExternalAttachmentInput = {
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
};

export type CreateExternalWorkflowInput = {
  externalBizId?: string;
  templateKey?: string;
  creatorProfileId?: string;
  creatorEmail?: string;
  title: string;
  body: string;
  urgency?: DocumentUrgency;
  formData?: Record<string, unknown>;
  approvalSteps?: ExternalApprovalStepInput[];
  ccProfileIds?: string[];
  ccEmails?: string[];
  callbackUrl?: string;
  attachments?: ExternalAttachmentInput[];
};

export type ExternalWorkflowApiResponse =
  | {
      ok: true;
      status: number;
      replayed?: boolean;
      data: Record<string, unknown>;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

type QueryLike = {
  select: (columns?: string) => QueryLike;
  insert: (row: Record<string, unknown>) => QueryLike;
  eq: (col: string, val: unknown) => QueryLike;
  order: (col: string, opts?: { ascending?: boolean }) => QueryLike;
  single: () => PromiseLike<{ data: unknown; error: unknown }>;
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
} & PromiseLike<{ data: unknown; error: unknown }>;

function fromTable(client: ServiceSupabaseLike, table: string): QueryLike {
  return client.from(table) as QueryLike;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "外部流程处理失败";
}

function isWorkflowGraph(value: unknown): value is BpmWorkflowGraph {
  return (
    typeof value === "object" &&
    value !== null &&
    "nodes" in value &&
    "edges" in value &&
    Array.isArray((value as BpmWorkflowGraph).nodes) &&
    Array.isArray((value as BpmWorkflowGraph).edges)
  );
}

export function validateHttpCallbackUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, url: "" };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "回调地址仅支持 http 或 https 协议" };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: "回调地址格式无效" };
  }
}

function resolveProfileIds(
  directory: OrgDirectorySnapshot,
  ids?: string[],
  emails?: string[],
): { ok: true; profileIds: string[] } | { ok: false; error: string } {
  const byId = new Map(directory.profiles.map((p) => [p.id, p]));
  const byEmail = new Map(
    directory.profiles
      .filter((p) => typeof p.email === "string" && p.email.trim().length > 0)
      .map((p) => [p.email!.trim().toLowerCase(), p]),
  );
  const resolved: string[] = [];

  for (const id of ids ?? []) {
    const cleaned = id.trim();
    if (!cleaned) continue;
    if (!byId.has(cleaned)) {
      return { ok: false, error: `找不到启用的组织用户 ID：${cleaned}` };
    }
    if (!resolved.includes(cleaned)) {
      resolved.push(cleaned);
    }
  }

  for (const email of emails ?? []) {
    const cleaned = email.trim().toLowerCase();
    if (!cleaned) continue;
    const matched = byEmail.get(cleaned);
    if (!matched) {
      return { ok: false, error: `找不到启用的组织用户邮箱：${email}` };
    }
    if (!resolved.includes(matched.id)) {
      resolved.push(matched.id);
    }
  }

  return { ok: true, profileIds: resolved };
}

function sanitizeDisplayFileName(name: string) {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]+/g, "-")
    .trim();
  return cleaned || "attachment";
}

function sanitizeStorageFileName(name: string) {
  const trimmed = name.trim();
  const dotIndex = trimmed.lastIndexOf(".");
  const rawExt =
    dotIndex > 0 ? trimmed.slice(dotIndex).replace(/[^a-zA-Z0-9.]+/g, "").toLowerCase() : "";
  const rawBase = dotIndex > 0 ? trimmed.slice(0, dotIndex) : trimmed;
  const asciiBase = rawBase.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${asciiBase || "file"}${rawExt}`;
}

export function buildIdempotencyRequestFingerprint(input: CreateExternalWorkflowInput): string {
  return sha256Json({
    externalBizId: input.externalBizId?.trim() ?? "",
    templateKey: input.templateKey?.trim() || "general_document",
    creatorProfileId: input.creatorProfileId?.trim() ?? "",
    creatorEmail: input.creatorEmail?.trim().toLowerCase() ?? "",
    title: input.title.trim(),
    body: input.body.trim(),
    urgency: input.urgency ?? "normal",
    formData: input.formData ?? {},
    approvalSteps: input.approvalSteps ?? [],
    ccProfileIds: input.ccProfileIds ?? [],
    ccEmails: input.ccEmails ?? [],
    callbackUrl: input.callbackUrl?.trim() ?? "",
    attachments: (input.attachments ?? []).map((a) => ({
      fileName: a.fileName,
      contentType: a.contentType,
      size: a.bytes.byteLength,
    })),
  });
}

export async function createAndStartExternalWorkflow(
  serviceClient: ServiceSupabaseLike,
  apiClient: ExternalApiClientRecord,
  input: CreateExternalWorkflowInput,
  options?: { idempotencyKey?: string; directoryOverride?: OrgDirectorySnapshot },
): Promise<ExternalWorkflowApiResponse> {
  const title = input.title?.trim() ?? "";
  const rawBody = input.body ?? "";
  const body = normalizeRichTextForStorage(rawBody);
  const templateKey = input.templateKey?.trim() || "general_document";
  const urgency: DocumentUrgency =
    input.urgency === "urgent" || input.urgency === "critical" ? input.urgency : "normal";
  const externalBizId = input.externalBizId?.trim() ?? "";

  if (!title) {
    return { ok: false, status: 400, error: "公文标题（title）不能为空" };
  }
  if (!body || isRichTextEmpty(body)) {
    return { ok: false, status: 400, error: "公文正文（body）不能为空" };
  }

  const callbackValidation = validateHttpCallbackUrl(input.callbackUrl ?? "");
  if (!callbackValidation.ok) {
    return { ok: false, status: 400, error: callbackValidation.error };
  }

  const attachments = input.attachments ?? [];
  if (attachments.length > MAX_EXTERNAL_ATTACHMENTS) {
    return {
      ok: false,
      status: 400,
      error: `单次外部发起最多支持上传 ${MAX_EXTERNAL_ATTACHMENTS} 个附件`,
    };
  }
  for (const att of attachments) {
    if (!att.bytes || att.bytes.byteLength === 0) {
      return { ok: false, status: 400, error: `附件「${att.fileName}」内容不能为空` };
    }
    if (att.bytes.byteLength > MAX_ATTACHMENT_SIZE_BYTES) {
      return { ok: false, status: 400, error: `附件「${att.fileName}」超过 100MB 上限` };
    }
    if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(att.contentType)) {
      return {
        ok: false,
        status: 400,
        error: `附件「${att.fileName}」类型（${att.contentType}）不在白名单内`,
      };
    }
  }

  // 1. 幂等键校验（同应用 + 同键 + 同载荷直接重放，异载荷返回 409 冲突）
  const idempotencyKey = options?.idempotencyKey?.trim() ?? "";
  const requestHash = buildIdempotencyRequestFingerprint(input);
  if (idempotencyKey) {
    const existingRes = await fromTable(serviceClient, "external_idempotency_keys")
      .select("request_hash,response_status,response_body")
      .eq("client_id", apiClient.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (!existingRes.error && existingRes.data) {
      const existing = existingRes.data as {
        request_hash: string;
        response_status: number;
        response_body: Record<string, unknown>;
      };
      if (existing.request_hash !== requestHash) {
        return {
          ok: false,
          status: 409,
          error: "Idempotency-Key 已被不同的请求参数占用，请勿复用幂等键发起新流程",
        };
      }
      return {
        ok: true,
        status: existing.response_status || 201,
        replayed: true,
        data: existing.response_body,
      };
    }
  }

  // 2. 校验模板白名单并读取流程模板
  if (
    apiClient.allowedTemplates.length > 0 &&
    !apiClient.allowedTemplates.includes(templateKey)
  ) {
    return {
      ok: false,
      status: 403,
      error: `当前外部接入应用未被授权发起模板「${templateKey}」`,
    };
  }

  const tplRes = await fromTable(serviceClient, "document_templates")
    .select("id,key,name,version,is_active,flow_mode,workflow_graph")
    .eq("key", templateKey)
    .maybeSingle();

  if (tplRes.error || !tplRes.data) {
    return { ok: false, status: 404, error: `流程模板「${templateKey}」不存在` };
  }

  const template = tplRes.data as {
    id: string;
    key: string;
    name: string;
    version: number | null;
    is_active: boolean;
    flow_mode?: string;
    workflow_graph?: unknown;
  };
  if (!template.is_active) {
    return { ok: false, status: 400, error: `流程模板「${template.name}」已停用` };
  }

  // 3. 读取组织目录并解析发起人
  const directory =
    options?.directoryOverride ?? (await loadOrgDirectoryAsService(serviceClient));

  const creatorResolve = resolveProfileIds(
    directory,
    input.creatorProfileId ? [input.creatorProfileId] : [],
    input.creatorEmail ? [input.creatorEmail] : [],
  );
  if (!creatorResolve.ok) {
    return { ok: false, status: 400, error: creatorResolve.error };
  }
  const creatorId = creatorResolve.profileIds[0];
  if (!creatorId) {
    return {
      ok: false,
      status: 400,
      error: "请提供有效的流程发起人（creatorEmail 或 creatorProfileId）",
    };
  }

  // 4. 解析自定义审批步骤（如传入）或采用模板标准 BPM 图
  let customWorkflowGraph: BpmWorkflowGraph | null = null;
  let effectiveGraph: BpmWorkflowGraph | null = null;

  const hasCustomSteps = Array.isArray(input.approvalSteps) && input.approvalSteps.length > 0;
  const ccResolve = resolveProfileIds(directory, input.ccProfileIds, input.ccEmails);
  if (!ccResolve.ok) {
    return { ok: false, status: 400, error: ccResolve.error };
  }

  if (hasCustomSteps) {
    const compiledSteps: FreeFlowApprovalStep[] = [];
    for (let idx = 0; idx < input.approvalSteps!.length; idx += 1) {
      const rawStep = input.approvalSteps![idx];
      const assignees = resolveProfileIds(
        directory,
        rawStep.assigneeIds,
        rawStep.assigneeEmails,
      );
      if (!assignees.ok) {
        return { ok: false, status: 400, error: assignees.error };
      }
      if (assignees.profileIds.length === 0) {
        return {
          ok: false,
          status: 400,
          error: `第 ${idx + 1} 个审批节点「${rawStep.name || "未命名"}」未指定有效审批人`,
        };
      }
      const mode: BpmApprovalMode =
        rawStep.approvalMode === "parallel" || rawStep.approvalMode === "countersign"
          ? rawStep.approvalMode
          : "serial";
      compiledSteps.push({
        id: `ext_step_${idx + 1}`,
        name: rawStep.name?.trim() || `外部审批节点 ${idx + 1}`,
        approvalMode: mode,
        assigneeIds: assignees.profileIds,
      });
    }

    try {
      customWorkflowGraph = compileFreeFlowToWorkflowGraph({
        steps: compiledSteps,
        enableCc: ccResolve.profileIds.length > 0,
        ccRecipientIds: ccResolve.profileIds,
        publishConfig: createDefaultPublishConfig(),
      });
      effectiveGraph = customWorkflowGraph;
    } catch (err) {
      return { ok: false, status: 400, error: errorMessage(err) };
    }
  } else if (isWorkflowGraph(template.workflow_graph)) {
    effectiveGraph = template.workflow_graph;
  } else {
    return {
      ok: false,
      status: 400,
      error: `模板「${template.name}」未配置默认 BPM 流程图，请在请求体传入 approvalSteps`,
    };
  }

  // 5. 运行 BPM 引擎推演初始执行计划
  const targetDocumentId = randomUUID();
  const normalizedFormData =
    input.formData && typeof input.formData === "object" && !Array.isArray(input.formData)
      ? input.formData
      : {};

  let startPlan: ReturnType<typeof startWorkflow>;
  try {
    startPlan = startWorkflow({
      graph: effectiveGraph,
      context: {
        documentId: targetDocumentId,
        title,
        urgency,
        creatorId,
        formData: normalizedFormData,
        directory,
      },
    });
  } catch (err) {
    return { ok: false, status: 422, error: `流程推演失败：${errorMessage(err)}` };
  }

  // 6. 调用仅限 service_role 的原子 RPC 一次性落库并启动流程
  const rpcRes = await serviceClient.rpc?.("service_create_and_start_external_document", {
    target_document_id: targetDocumentId,
    target_client_id: apiClient.id,
    creator_profile_id: creatorId,
    target_template_id: template.id,
    template_version: template.version ?? 1,
    doc_title: title,
    doc_body: body,
    doc_urgency: urgency,
    doc_form_data: normalizedFormData,
    doc_custom_workflow_graph: customWorkflowGraph,
    graph_snapshot: effectiveGraph,
    transition_payload: startPlan,
    doc_external_biz_id: externalBizId,
    doc_external_callback_url: callbackValidation.url,
  });

  if (!rpcRes || rpcRes.error) {
    return { ok: false, status: 500, error: errorMessage(rpcRes?.error) };
  }

  // 7. 如有附件，上传至私有 Storage 桶并写入 attachments 表
  const uploadedAttachments: Array<{
    id: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
  }> = [];

  if (attachments.length > 0 && serviceClient.storage) {
    const bucket = serviceClient.storage.from(ATTACHMENT_BUCKET);
    for (const att of attachments) {
      const displayName = sanitizeDisplayFileName(att.fileName);
      const objectPath = `${targetDocumentId}/${creatorId}/${Date.now()}-${randomUUID().slice(0, 8)}-${sanitizeStorageFileName(displayName)}`;
      const uploadRes = await bucket.upload(objectPath, Buffer.from(att.bytes), {
        contentType: att.contentType,
        upsert: false,
      });
      if (uploadRes.error) {
        return {
          ok: false,
          status: 502,
          error: `流程已启动（${targetDocumentId}），但附件「${displayName}」上传失败：${errorMessage(uploadRes.error)}`,
        };
      }

      const attInsert = await fromTable(serviceClient, "attachments")
        .insert({
          bucket: ATTACHMENT_BUCKET,
          content_type: att.contentType,
          document_id: targetDocumentId,
          file_name: displayName,
          object_path: objectPath,
          size_bytes: att.bytes.byteLength,
          uploaded_by: creatorId,
        })
        .select("id")
        .single();

      if (attInsert.error || !attInsert.data) {
        await bucket.remove([objectPath]);
        return {
          ok: false,
          status: 500,
          error: `附件「${displayName}」元数据写入失败：${errorMessage(attInsert.error)}`,
        };
      }

      uploadedAttachments.push({
        id: (attInsert.data as { id: string }).id,
        fileName: displayName,
        contentType: att.contentType,
        sizeBytes: att.bytes.byteLength,
      });
    }
  }

  const responseData = {
    documentId: targetDocumentId,
    externalBizId,
    templateKey: template.key,
    title,
    status: startPlan.documentStatus,
    currentStep: startPlan.currentStep,
    instanceId: startPlan.instanceId,
    pendingTaskCount: startPlan.insertTasks.filter((t) => t.taskStatus === "pending").length,
    attachments: uploadedAttachments,
    detailPath: `/documents/${targetDocumentId}`,
    callbackUrl: callbackValidation.url || apiClient.webhookUrl || "",
  };

  // 8. 持久化幂等响应快照
  if (idempotencyKey) {
    await fromTable(serviceClient, "external_idempotency_keys").insert({
      client_id: apiClient.id,
      idempotency_key: idempotencyKey,
      request_hash: requestHash,
      document_id: targetDocumentId,
      response_status: 201,
      response_body: responseData,
    });
  }

  return {
    ok: true,
    status: 201,
    data: responseData,
  };
}

export async function getExternalWorkflowStatus(
  serviceClient: ServiceSupabaseLike,
  apiClient: ExternalApiClientRecord,
  documentId: string,
): Promise<ExternalWorkflowApiResponse> {
  if (!documentId.trim()) {
    return { ok: false, status: 400, error: "缺少公文编号" };
  }

  const docRes = await fromTable(serviceClient, "documents")
    .select(
      "id,title,status,urgency,current_step,form_data,external_client_id,external_biz_id,external_callback_url,submitted_at,completed_at,created_at,updated_at,creator:profiles!documents_creator_id_fkey(id,name,email),document_templates(key,name)",
    )
    .eq("id", documentId)
    .maybeSingle();

  if (docRes.error || !docRes.data) {
    return { ok: false, status: 404, error: "流程单据不存在" };
  }

  const doc = docRes.data as {
    id: string;
    title: string;
    status: string;
    urgency: string;
    current_step: string;
    form_data: Record<string, unknown> | null;
    external_client_id: string | null;
    external_biz_id: string | null;
    external_callback_url: string | null;
    submitted_at: string | null;
    completed_at: string | null;
    created_at: string;
    updated_at: string;
    creator?: { id: string; name: string; email: string } | Array<{ id: string; name: string; email: string }> | null;
    document_templates?: { key: string; name: string } | Array<{ key: string; name: string }> | null;
  };

  // 严格应用隔离：仅允许查询本外部接入应用自己发起的单据
  if (doc.external_client_id !== apiClient.id) {
    return { ok: false, status: 404, error: "流程单据不存在或无权访问" };
  }

  const [tasksRes, attRes] = await Promise.all([
    fromTable(serviceClient, "approval_tasks")
      .select(
        "id,step_key,step_name,sequence_no,task_status,decision,comment,acted_at,assignee:profiles!approval_tasks_assignee_id_fkey(id,name,email)",
      )
      .eq("document_id", documentId)
      .order("created_at", { ascending: true }),
    fromTable(serviceClient, "attachments")
      .select("id,file_name,content_type,size_bytes,created_at")
      .eq("document_id", documentId)
      .order("created_at", { ascending: true }),
  ]);

  const creator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
  const tpl = Array.isArray(doc.document_templates)
    ? doc.document_templates[0]
    : doc.document_templates;

  const tasks = (
    (tasksRes.data as Array<{
      id: string;
      step_key: string;
      step_name: string | null;
      sequence_no: number | null;
      task_status: string;
      decision: string | null;
      comment: string | null;
      acted_at: string | null;
      assignee?: { id: string; name: string; email: string } | Array<{ id: string; name: string; email: string }> | null;
    }> | null) ?? []
  ).map((t) => {
    const assignee = Array.isArray(t.assignee) ? t.assignee[0] : t.assignee;
    return {
      taskId: t.id,
      stepKey: t.step_key,
      stepName: t.step_name ?? t.step_key,
      sequenceNo: t.sequence_no ?? 1,
      status: t.task_status,
      decision: t.decision,
      comment: t.comment ?? "",
      actedAt: t.acted_at,
      assignee: assignee
        ? { id: assignee.id, name: assignee.name, email: assignee.email }
        : null,
    };
  });

  const attachments = (
    (attRes.data as Array<{
      id: string;
      file_name: string;
      content_type: string | null;
      size_bytes: number | null;
      created_at: string;
    }> | null) ?? []
  ).map((a) => ({
    id: a.id,
    fileName: a.file_name,
    contentType: a.content_type ?? "application/octet-stream",
    sizeBytes: a.size_bytes ?? 0,
    createdAt: a.created_at,
  }));

  return {
    ok: true,
    status: 200,
    data: {
      documentId: doc.id,
      externalBizId: doc.external_biz_id ?? "",
      templateKey: tpl?.key ?? "",
      templateName: tpl?.name ?? "",
      title: doc.title,
      status: doc.status,
      urgency: doc.urgency,
      currentStep: doc.current_step,
      formData: doc.form_data ?? {},
      creator: creator ? { id: creator.id, name: creator.name, email: creator.email } : null,
      submittedAt: doc.submitted_at,
      completedAt: doc.completed_at,
      createdAt: doc.created_at,
      updatedAt: doc.updated_at,
      tasks,
      attachments,
    },
  };
}
