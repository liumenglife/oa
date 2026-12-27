import { NextResponse, type NextRequest } from "next/server";
import { authenticateExternalApiRequest } from "@/lib/integrations/auth";
import {
  createAndStartExternalWorkflow,
  type CreateExternalWorkflowInput,
  type ExternalAttachmentInput,
} from "@/lib/integrations/workflows";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

function decodeBase64Attachments(rawList: unknown): ExternalAttachmentInput[] {
  if (!Array.isArray(rawList)) {
    return [];
  }
  const out: ExternalAttachmentInput[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const fileName = typeof obj.fileName === "string" ? obj.fileName.trim() : "";
    const contentType =
      typeof obj.contentType === "string" && obj.contentType.trim()
        ? obj.contentType.trim()
        : "application/octet-stream";
    const contentBase64 = typeof obj.contentBase64 === "string" ? obj.contentBase64.trim() : "";
    if (!fileName || !contentBase64) continue;
    // 兼容带 data:...;base64, 前缀或纯 base64
    const pureBase64 = contentBase64.includes(",")
      ? contentBase64.slice(contentBase64.indexOf(",") + 1)
      : contentBase64;
    const buf = Buffer.from(pureBase64, "base64");
    out.push({
      fileName,
      contentType,
      bytes: new Uint8Array(buf),
    });
  }
  return out;
}

export async function POST(request: NextRequest) {
  const serviceClient = createSupabaseServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json(
      { ok: false, error: "服务端未配置 SUPABASE_SERVICE_ROLE_KEY，无法启用开放接口" },
      { status: 503 },
    );
  }

  const auth = await authenticateExternalApiRequest(serviceClient, request.headers);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  let payload: Record<string, unknown> = {};
  let attachments: ExternalAttachmentInput[] = [];
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawPayload = formData.get("payload");
      if (typeof rawPayload === "string" && rawPayload.trim()) {
        const parsed = JSON.parse(rawPayload);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>;
        }
      } else {
        // 兼容直接表单字段
        payload = {
          externalBizId: String(formData.get("externalBizId") ?? ""),
          templateKey: String(formData.get("templateKey") ?? "general_document"),
          creatorEmail: String(formData.get("creatorEmail") ?? ""),
          creatorProfileId: String(formData.get("creatorProfileId") ?? ""),
          title: String(formData.get("title") ?? ""),
          body: String(formData.get("body") ?? ""),
          urgency: String(formData.get("urgency") ?? "normal"),
          callbackUrl: String(formData.get("callbackUrl") ?? ""),
        };
      }

      const fileEntries = [...formData.getAll("files"), ...formData.getAll("file")];
      for (const entry of fileEntries) {
        if (entry instanceof File && entry.size > 0) {
          const arrayBuf = await entry.arrayBuffer();
          attachments.push({
            fileName: entry.name || "attachment",
            contentType: entry.type || "application/octet-stream",
            bytes: new Uint8Array(arrayBuf),
          });
        }
      }
      if (attachments.length === 0 && Array.isArray(payload.attachments)) {
        attachments = decodeBase64Attachments(payload.attachments);
      }
    } else {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json({ ok: false, error: "请求体必须为 JSON 对象" }, { status: 400 });
      }
      payload = parsed as Record<string, unknown>;
      attachments = decodeBase64Attachments(payload.attachments);
    }
  } catch {
    return NextResponse.json({ ok: false, error: "请求体解析失败，请检查 JSON 或表单格式" }, { status: 400 });
  }

  const headerIdempotencyKey =
    request.headers.get("idempotency-key")?.trim() ||
    request.headers.get("x-idempotency-key")?.trim() ||
    (typeof payload.idempotencyKey === "string" ? payload.idempotencyKey.trim() : "");

  const input: CreateExternalWorkflowInput = {
    externalBizId: typeof payload.externalBizId === "string" ? payload.externalBizId : "",
    templateKey: typeof payload.templateKey === "string" ? payload.templateKey : "general_document",
    creatorProfileId:
      typeof payload.creatorProfileId === "string" ? payload.creatorProfileId : undefined,
    creatorEmail: typeof payload.creatorEmail === "string" ? payload.creatorEmail : undefined,
    title: typeof payload.title === "string" ? payload.title : "",
    body: typeof payload.body === "string" ? payload.body : "",
    urgency:
      payload.urgency === "urgent" || payload.urgency === "critical" ? payload.urgency : "normal",
    formData:
      payload.formData && typeof payload.formData === "object" && !Array.isArray(payload.formData)
        ? (payload.formData as Record<string, unknown>)
        : undefined,
    approvalSteps: Array.isArray(payload.approvalSteps)
      ? (payload.approvalSteps as CreateExternalWorkflowInput["approvalSteps"])
      : undefined,
    ccProfileIds: Array.isArray(payload.ccProfileIds)
      ? payload.ccProfileIds.map(String)
      : undefined,
    ccEmails: Array.isArray(payload.ccEmails) ? payload.ccEmails.map(String) : undefined,
    callbackUrl: typeof payload.callbackUrl === "string" ? payload.callbackUrl : undefined,
    attachments,
  };

  const result = await createAndStartExternalWorkflow(serviceClient, auth.client, input, {
    idempotencyKey: headerIdempotencyKey,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  const headers = new Headers();
  if (result.replayed) {
    headers.set("X-Idempotent-Replayed", "true");
  }
  return NextResponse.json(
    { ok: true, replayed: Boolean(result.replayed), data: result.data },
    { status: result.status, headers },
  );
}
