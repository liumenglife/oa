export type AttachmentMutationResult = { ok: true; attachmentId: string; documentId: string; fileName?: string; contentType?: string; sizeBytes?: number } | { ok: false; error: string };
export type AttachmentDownloadResult = { ok: true; url: string } | { ok: false; error: string };
export type AttachmentDeleteResult = { ok: true; attachmentId: string; documentId: string } | { ok: false; error: string };
export type AttachmentContentResult =
  | { ok: true; blob: Blob; fileName: string; contentType: string }
  | { ok: false; error: string; status: number };

type SupabaseResult<T = unknown> = { data: T | null; error: unknown };
type StorageBucketClient = {
  upload: (path: string, file: File, options?: { contentType?: string; upsert?: boolean }) => PromiseLike<SupabaseResult<{ path?: string }>>;
  remove: (paths: string[]) => PromiseLike<SupabaseResult>;
  createSignedUrl: (path: string, expiresIn: number, options?: { download?: string }) => PromiseLike<SupabaseResult<{ signedUrl?: string }>>;
  download?: (path: string) => PromiseLike<SupabaseResult<Blob>>;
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

function displayFileName(name: string) {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]+/g, "-")
    .trim();
  return cleaned || "attachment";
}

function storageObjectFileName(name: string) {
  const trimmed = name.trim();
  const dotIndex = trimmed.lastIndexOf(".");
  const rawExt = dotIndex > 0 ? trimmed.slice(dotIndex).replace(/[^a-zA-Z0-9.]+/g, "").toLowerCase() : "";
  const rawBase = dotIndex > 0 ? trimmed.slice(0, dotIndex) : trimmed;
  const asciiBase = rawBase.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${asciiBase || "file"}${rawExt}`;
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

  const fileName = displayFileName(file.name);
  const objectPath = `${documentId}/${actorProfileId}/${Date.now()}-${storageObjectFileName(file.name)}`;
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

export async function downloadDocumentAttachmentContent(
  client: AttachmentPersistenceClient,
  actorProfileId: string,
  attachmentId: string,
): Promise<AttachmentContentResult> {
  if (!attachmentId) {
    return { ok: false, error: "附件不能为空", status: 400 };
  }

  const attachmentResult = await query<{
    select: (columns?: string) => { eq: (column: string, value: string) => { single: () => Promise<SupabaseResult> } };
  }>(client.from("attachments"))
    .select("document_id,bucket,object_path,file_name,content_type")
    .eq("id", attachmentId)
    .single();

  if (attachmentResult.error || !attachmentResult.data) {
    return { ok: false, error: attachmentResult.error ? errorMessage(attachmentResult.error) : "附件不存在", status: 404 };
  }

  const documentId = fieldFromRow(attachmentResult.data, "document_id");
  const access = await canAccessDocument(client, actorProfileId, documentId);
  if (!access.ok) {
    return { ok: false, error: access.error, status: 403 };
  }

  const bucket = client.storage.from(fieldFromRow(attachmentResult.data, "bucket") || ATTACHMENT_BUCKET);
  if (!bucket.download) {
    return { ok: false, error: "当前存储客户端不支持内容读取", status: 500 };
  }

  const downloadResult = await bucket.download(fieldFromRow(attachmentResult.data, "object_path"));
  if (downloadResult.error || !downloadResult.data) {
    return { ok: false, error: downloadResult.error ? errorMessage(downloadResult.error) : "附件内容读取失败", status: 502 };
  }

  return {
    ok: true,
    blob: downloadResult.data,
    fileName: fieldFromRow(attachmentResult.data, "file_name") || "attachment",
    contentType: fieldFromRow(attachmentResult.data, "content_type") || "application/octet-stream",
  };
}

export async function deleteDocumentAttachment(
  client: AttachmentPersistenceClient,
  actorProfileId: string,
  attachmentId: string,
): Promise<AttachmentDeleteResult> {
  if (!attachmentId) {
    return { ok: false, error: "附件不能为空" };
  }

  const attachmentResult = await query<{
    select: (columns?: string) => { eq: (column: string, value: string) => { single: () => Promise<SupabaseResult> } };
  }>(client.from("attachments"))
    .select("id,document_id,bucket,object_path,file_name")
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

  const bucketName = fieldFromRow(attachmentResult.data, "bucket") || ATTACHMENT_BUCKET;
  const objectPath = fieldFromRow(attachmentResult.data, "object_path");
  const fileName = fieldFromRow(attachmentResult.data, "file_name");

  const deleteRowResult = await query<{
    delete: () => { eq: (column: string, value: string) => Promise<SupabaseResult> };
  }>(client.from("attachments"))
    .delete()
    .eq("id", attachmentId);

  if (deleteRowResult.error) {
    return { ok: false, error: errorMessage(deleteRowResult.error) };
  }

  if (objectPath) {
    await client.storage.from(bucketName).remove([objectPath]);
  }

  await client.rpc?.("append_audit_log", {
    actor_profile_id: actorProfileId,
    target_document_id: documentId,
    event_action: "attachment.deleted",
    event_details: { attachmentId, fileName },
  });

  return { ok: true, attachmentId, documentId };
}
