import { describe, expect, it, vi } from "vitest";

import { createAttachmentDownloadUrl, uploadDocumentAttachment } from "@/lib/attachment-persistence";

function storageBucket(options: {
  upload?: { data?: unknown; error?: unknown };
  remove?: { data?: unknown; error?: unknown };
  signedUrl?: { data?: unknown; error?: unknown };
} = {}) {
  return {
    upload: vi.fn().mockResolvedValue(options.upload ?? { data: { path: "doc-1/file.txt" }, error: null }),
    remove: vi.fn().mockResolvedValue(options.remove ?? { data: null, error: null }),
    createSignedUrl: vi.fn().mockResolvedValue(options.signedUrl ?? { data: { signedUrl: "https://signed.example/file.txt" }, error: null }),
  };
}

function client(options: {
  rpc?: { data?: unknown; error?: unknown };
  insert?: { data?: unknown; error?: unknown };
  attachment?: { data?: unknown; error?: unknown };
  bucket?: ReturnType<typeof storageBucket>;
} = {}) {
  const bucket = options.bucket ?? storageBucket();
  const insertSingle = vi.fn().mockResolvedValue(options.insert ?? { data: { id: "att-1", document_id: "doc-1" }, error: null });
  const attachmentSingle = vi.fn().mockResolvedValue(options.attachment ?? { data: { document_id: "doc-1", bucket: "oa-attachments", object_path: "doc-1/file.txt", file_name: "file.txt" }, error: null });
  const from = vi.fn((table: string) => {
    if (table === "attachments") {
      return {
        insert: vi.fn(() => ({ select: vi.fn(() => ({ single: insertSingle })) })),
        select: vi.fn(() => ({ eq: vi.fn(() => ({ single: attachmentSingle })) })),
      };
    }
    throw new Error(`Unexpected table: ${table}`);
  });

  return {
    rpc: vi.fn().mockResolvedValue(options.rpc ?? { data: true, error: null }),
    from,
    storage: { from: vi.fn(() => bucket) },
    bucket,
  };
}

describe("attachment persistence service", () => {
  it("uploads a document attachment after checking document access and records metadata", async () => {
    const testClient = client();
    const file = new File(["hello"], " file.txt ", { type: "text/plain" });

    await expect(uploadDocumentAttachment(testClient, "profile-1", "doc-1", file)).resolves.toEqual({ ok: true, attachmentId: "att-1", documentId: "doc-1" });

    expect(testClient.rpc).toHaveBeenCalledWith("can_profile_access_document", {
      actor_profile_id: "profile-1",
      target_document_id: "doc-1",
    });
    expect(testClient.storage.from).toHaveBeenCalledWith("oa-attachments");
    expect(testClient.bucket.upload).toHaveBeenCalledWith(expect.stringMatching(/^doc-1\/profile-1\/\d+-file\.txt$/), file, { contentType: "text/plain", upsert: false });
    expect(testClient.from).toHaveBeenCalledWith("attachments");
  });

  it("removes the storage object when database metadata insert fails", async () => {
    const testClient = client({ insert: { data: null, error: { message: "insert failed" } } });

    await expect(uploadDocumentAttachment(testClient, "profile-1", "doc-1", new File(["hello"], "file.txt", { type: "text/plain" }))).resolves.toEqual({ ok: false, error: "insert failed" });

    expect(testClient.bucket.remove).toHaveBeenCalledWith([expect.stringMatching(/^doc-1\/profile-1\/\d+-file\.txt$/)]);
  });

  it("returns a cleanup failure error when metadata insert and storage cleanup both fail", async () => {
    const testClient = client({
      insert: { data: null, error: { message: "insert failed" } },
      bucket: storageBucket({ remove: { data: null, error: { message: "remove failed" } } }),
    });

    await expect(uploadDocumentAttachment(testClient, "profile-1", "doc-1", new File(["hello"], "file.txt", { type: "text/plain" }))).resolves.toEqual({
      ok: false,
      error: "附件上传未完成，且清理失败：remove failed",
    });
  });

  it("rejects oversized attachment uploads before storage upload", async () => {
    const testClient = client();
    const file = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.pdf", { type: "application/pdf" });

    await expect(uploadDocumentAttachment(testClient, "profile-1", "doc-1", file)).resolves.toEqual({ ok: false, error: "附件不能超过 10MB" });

    expect(testClient.bucket.upload).not.toHaveBeenCalled();
  });

  it("rejects unsupported attachment mime types before storage upload", async () => {
    const testClient = client();
    const file = new File(["hello"], "script.js", { type: "application/javascript" });

    await expect(uploadDocumentAttachment(testClient, "profile-1", "doc-1", file)).resolves.toEqual({ ok: false, error: "附件类型不支持" });

    expect(testClient.bucket.upload).not.toHaveBeenCalled();
  });

  it("returns storage upload failures without writing metadata", async () => {
    const testClient = client({ bucket: storageBucket({ upload: { data: null, error: { message: "upload failed" } } }) });

    await expect(uploadDocumentAttachment(testClient, "profile-1", "doc-1", new File(["hello"], "file.txt", { type: "text/plain" }))).resolves.toEqual({ ok: false, error: "upload failed" });

    expect(testClient.from).not.toHaveBeenCalledWith("attachments");
  });

  it("rejects attachment uploads when the actor cannot access the document", async () => {
    const testClient = client({ rpc: { data: false, error: null } });

    await expect(uploadDocumentAttachment(testClient, "profile-1", "doc-1", new File(["hello"], "file.txt", { type: "text/plain" }))).resolves.toEqual({ ok: false, error: "无权访问该公文" });

    expect(testClient.bucket.upload).not.toHaveBeenCalled();
  });

  it("creates a signed download URL after checking the attachment document access", async () => {
    const testClient = client();

    await expect(createAttachmentDownloadUrl(testClient, "profile-1", "att-1")).resolves.toEqual({ ok: true, url: "https://signed.example/file.txt" });

    expect(testClient.rpc).toHaveBeenCalledWith("can_profile_access_document", {
      actor_profile_id: "profile-1",
      target_document_id: "doc-1",
    });
    expect(testClient.bucket.createSignedUrl).toHaveBeenCalledWith("doc-1/file.txt", 300, { download: "file.txt" });
  });

  it("returns attachment lookup failures before checking document access", async () => {
    const testClient = client({ attachment: { data: null, error: { message: "not allowed" } } });

    await expect(createAttachmentDownloadUrl(testClient, "profile-1", "att-1")).resolves.toEqual({ ok: false, error: "not allowed" });

    expect(testClient.rpc).not.toHaveBeenCalled();
    expect(testClient.bucket.createSignedUrl).not.toHaveBeenCalled();
  });

  it("does not create signed download URLs when the actor cannot access the attachment document", async () => {
    const testClient = client({ rpc: { data: false, error: null } });

    await expect(createAttachmentDownloadUrl(testClient, "profile-1", "att-1")).resolves.toEqual({ ok: false, error: "无权访问该公文" });

    expect(testClient.bucket.createSignedUrl).not.toHaveBeenCalled();
  });

  it("returns signed URL creation failures", async () => {
    const testClient = client({ bucket: storageBucket({ signedUrl: { data: null, error: { message: "sign failed" } } }) });

    await expect(createAttachmentDownloadUrl(testClient, "profile-1", "att-1")).resolves.toEqual({ ok: false, error: "sign failed" });
  });
});
