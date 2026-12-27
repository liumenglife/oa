export type AttachmentMutationResult = { ok: true; attachmentId: string; documentId: string } | { ok: false; error: string };
export type AttachmentDownloadResult = { ok: true; url: string } | { ok: false; error: string };

type SupabaseResult<T = unknown> = { data: T | null; error: unknown };
type StorageBucketClient = {
  upload: (path: string, file: File, options?: { contentType?: string; upsert?: boolean }) => PromiseLike<SupabaseResult<{ path?: string }>>;
  remove: (paths: string[]) => PromiseLike<SupabaseResult>;
  createSignedUrl: (path: string, expiresIn: number, options?: { download?: string }) => PromiseLike<SupabaseResult<{ signedUrl?: string }>>;
};

export type AttachmentPersistenceClient = {
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<SupabaseResult>;
  from: (table: string) => unknown;
  storage: {
    from: (bucket: string) => StorageBucketClient;
  };
};

const ATTACHMENT_BUCKET = "oa-attachments";
const MAX_ATTACHMENT_SIZE_BYTES = 100 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 300;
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

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "附件操作失败";
}

function query<T>(value: unknown) {
  return value as T;
}

function safeFileName(name: string) {
  const normalized = name.trim().replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "");
  return normalized || "attachment";
}

function fieldFromRow(data: unknown, field: string) {
  if (typeof data === "object" && data && field in data && typeof (data as Record<string, unknown>)[field] === "string") {
    return (data as Record<string, string>)[field];
  }
  return "";
}

async function canAccessDocument(client: AttachmentPersistenceClient, actorProfileId: string, documentId: string) {
  const result = await client.rpc?.("can_profile_access_document", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
  });
  if (!result || result.error) {
    return { ok: false as const, error: result?.error ? errorMessage(result.error) : "无权访问该公文" };
  }
  return result.data === true ? { ok: true as const } : { ok: false as const, error: "无权访问该公文" };
}

async function appendAttachmentAuditLog(client: AttachmentPersistenceClient, actorProfileId: string, documentId: string, attachmentId: string, fileName: string) {
  const result = await client.rpc?.("append_audit_log", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
    event_action: "attachment.uploaded",
    event_details: { attachmentId, fileName },
  });
  if (!result) {
    return { ok: false as const, error: "附件审计记录失败：数据库操作失败" };
  }
  if (result.error) {
    return { ok: false as const, error: `附件审计记录失败：${errorMessage(result.error)}` };
  }
  return { ok: true as const };
}

async function cleanupUploadedAttachment(client: AttachmentPersistenceClient, bucket: StorageBucketClient, attachmentId: string, objectPath: string) {
  const deleteResult = await query<{
    delete: () => { eq: (column: string, value: string) => Promise<SupabaseResult> };
  }>(client.from("attachments"))
    .delete()
    .eq("id", attachmentId);
  const removeResult = await bucket.remove([objectPath]);
  const cleanupErrors = [deleteResult.error, removeResult.error].filter(Boolean).map(errorMessage);

  return cleanupErrors.length > 0 ? { ok: false as const, error: cleanupErrors.join("；") } : { ok: true as const };
}

export async function uploadDocumentAttachment(
  client: AttachmentPersistenceClient,
  actorProfileId: string,
  documentId: string,
  file: File,
): Promise<AttachmentMutationResult> {
  if (!documentId) {
    return { ok: false, error: "公文不能为空" };
  }
  if (!file || file.size === 0) {
    return { ok: false, error: "附件不能为空" };
  }
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return { ok: false, error: "附件不能超过 100MB" };
  }
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(file.type)) {
    return { ok: false, error: "附件类型不支持" };
  }

  const access = await canAccessDocument(client, actorProfileId, documentId);
  if (!access.ok) {
    return access;
  }

  const fileName = safeFileName(file.name);
  const objectPath = `${documentId}/${actorProfileId}/${Date.now()}-${fileName}`;
  const bucket = client.storage.from(ATTACHMENT_BUCKET);
  const uploadResult = await bucket.upload(objectPath, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (uploadResult.error) {
    return { ok: false, error: errorMessage(uploadResult.error) };
  }

  const insertResult = await query<{
    insert: (row: Record<string, unknown>) => { select: (columns?: string) => { single: () => Promise<SupabaseResult> } };
  }>(client.from("attachments"))
    .insert({
      bucket: ATTACHMENT_BUCKET,
      content_type: file.type || "application/octet-stream",
      document_id: documentId,
      file_name: fileName,
      object_path: objectPath,
      size_bytes: file.size,
      uploaded_by: actorProfileId,
    })
    .select("id,document_id")
    .single();

  if (insertResult.error) {
    const removeResult = await bucket.remove([objectPath]);
    if (removeResult.error) {
      return { ok: false, error: `附件上传未完成，且清理失败：${errorMessage(removeResult.error)}` };
    }
    return { ok: false, error: errorMessage(insertResult.error) };
  }

  const attachmentId = fieldFromRow(insertResult.data, "id");
  if (!attachmentId) {
    return { ok: false, error: "附件记录创建失败" };
  }

  const auditResult = await appendAttachmentAuditLog(client, actorProfileId, documentId, attachmentId, fileName);
  if (!auditResult.ok) {
    const cleanupResult = await cleanupUploadedAttachment(client, bucket, attachmentId, objectPath);
    if (!cleanupResult.ok) {
      return { ok: false, error: `${auditResult.error}；清理失败：${cleanupResult.error}` };
    }
    return auditResult;
  }

  return { ok: true, attachmentId, documentId };
}

function normalizeBrowserDownloadUrl(signedUrl: string) {
  try {
    const parsed = new URL(signedUrl);
    if (parsed.hostname === "host.docker.internal") {
      parsed.hostname = "127.0.0.1";
      return parsed.toString();
    }
    return signedUrl;
  } catch {
    return signedUrl;
  }
}

export async function createAttachmentDownloadUrl(
  client: AttachmentPersistenceClient,
  actorProfileId: string,
  attachmentId: string,
): Promise<AttachmentDownloadResult> {
  if (!attachmentId) {
    return { ok: false, error: "附件不能为空" };
  }

  const attachmentResult = await query<{
    select: (columns?: string) => { eq: (column: string, value: string) => { single: () => Promise<SupabaseResult> } };
  }>(client.from("attachments"))
    .select("document_id,bucket,object_path,file_name")
    .eq("id", attachmentId)
    .single();

  if (attachmentResult.error || !attachmentResult.data) {
    return { ok: false, error: attachmentResult.error ? errorMessage(attachmentResult.error) : "附件不存在" };
  }

  const documentId = fieldFromRow(attachmentResult.data, "document_id");
  const access = await canAccessDocument(client, actorProfileId, documentId);
  if (!access.ok) {
    return access;
  }

  const signedUrlResult = await client.storage
    .from(fieldFromRow(attachmentResult.data, "bucket") || ATTACHMENT_BUCKET)
    .createSignedUrl(fieldFromRow(attachmentResult.data, "object_path"), SIGNED_URL_TTL_SECONDS, { download: fieldFromRow(attachmentResult.data, "file_name") });
  if (signedUrlResult.error || !signedUrlResult.data?.signedUrl) {
    return { ok: false, error: signedUrlResult.error ? errorMessage(signedUrlResult.error) : "下载链接创建失败" };
  }

  return { ok: true, url: normalizeBrowserDownloadUrl(signedUrlResult.data.signedUrl) };
}
