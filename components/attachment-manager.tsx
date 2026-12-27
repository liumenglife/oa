"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import type { DocumentAttachmentItem } from "@/lib/document-queries";

type AttachmentManagerProps = {
  documentId: string;
  initialAttachments: DocumentAttachmentItem[];
  initialError?: string;
  readOnly?: boolean;
};

const PREVIEWABLE_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
]);

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileExtensionBadge(fileName: string, contentType: string) {
  const dot = fileName.lastIndexOf(".");
  if (dot >= 0 && dot < fileName.length - 1) {
    return fileName.slice(dot + 1).toUpperCase().slice(0, 6);
  }
  if (contentType === "application/pdf") return "PDF";
  if (contentType === "image/png") return "PNG";
  if (contentType === "image/jpeg") return "JPG";
  if (contentType === "text/plain") return "TXT";
  return "FILE";
}

function canPreviewAttachment(item: DocumentAttachmentItem) {
  if (PREVIEWABLE_MIME_TYPES.has(item.contentType)) {
    return true;
  }
  const lower = item.fileName.toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".txt");
}

export function AttachmentManager({ documentId, initialAttachments, initialError, readOnly = false }: AttachmentManagerProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [attachments, setAttachments] = useState<DocumentAttachmentItem[]>(initialAttachments);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string>("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>(initialError ?? "");
  const [successMessage, setSuccessMessage] = useState<string>("");

  useEffect(() => {
    setAttachments(initialAttachments);
  }, [initialAttachments]);

  useEffect(() => {
    if (readOnly) {
      setSuccessMessage("");
      setErrorMessage("");
    }
  }, [readOnly]);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((file) => file.size > 0);
    if (files.length === 0) {
      return;
    }

    setIsUploading(true);
    setErrorMessage("");
    setSuccessMessage("");

    const errors: string[] = [];
    let successCount = 0;

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      setUploadStatus(`正在上传 (${index + 1}/${files.length})：${file.name}`);

      const formData = new FormData();
      formData.append("documentId", documentId);
      formData.append("files", file);

      try {
        const response = await fetch("/api/attachments", {
          method: "POST",
          body: formData,
        });
        const payload = (await response.json().catch(() => null)) as
          | { ok?: boolean; uploaded?: DocumentAttachmentItem[]; error?: string }
          | null;

        if (!response.ok || !payload?.ok) {
          errors.push(`${file.name}：${payload?.error || `上传失败（HTTP ${response.status}）`}`);
          continue;
        }

        if (Array.isArray(payload.uploaded) && payload.uploaded.length > 0) {
          setAttachments((prev) => [...prev, ...payload.uploaded!]);
          successCount += payload.uploaded.length;
        }
      } catch {
        errors.push(`${file.name}：网络请求失败，请检查文件是否超过 100MB 或稍后重试`);
      }
    }

    setIsUploading(false);
    setUploadStatus("");
    if (inputRef.current) {
      inputRef.current.value = "";
    }

    if (errors.length > 0) {
      setErrorMessage(errors.join("；"));
    }
    if (successCount > 0) {
      setSuccessMessage(`已成功上传 ${successCount} 个附件。`);
      router.refresh();
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      void uploadFiles(event.target.files);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isUploading) {
      return;
    }
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void uploadFiles(event.dataTransfer.files);
    }
  };

  const handleDelete = async (attachment: DocumentAttachmentItem) => {
    setDeletingId(attachment.id);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response = await fetch(`/api/attachments/${encodeURIComponent(attachment.id)}`, {
        method: "DELETE",
      });
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;

      if (!response.ok || !payload?.ok) {
        setErrorMessage(payload?.error || "删除附件失败");
        return;
      }

      setAttachments((prev) => prev.filter((item) => item.id !== attachment.id));
      setSuccessMessage(`已删除附件：${attachment.fileName}`);
      router.refresh();
    } catch {
      setErrorMessage("删除请求失败，请稍后重试");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="attachment-placeholder" aria-labelledby="attachment-title">
      <div className="attachment-header">
        <div>
          <strong id="attachment-title">附件</strong>
          {readOnly ? (
            <p className="intro">公文已进入审批流转，附件当前为只读状态，仅支持在线预览与下载。</p>
          ) : (
            <p className="intro">支持拖拽或批量选择多个文件（PDF、Word、Excel、PNG、JPG、TXT），单个文件不超过 100MB。</p>
          )}
        </div>
        <span className="badge badge-neutral tabular-nums">{attachments.length} 个附件</span>
      </div>

      {!readOnly && errorMessage ? (
        <p className="form-error" role="alert">
          {errorMessage}
        </p>
      ) : null}
      {!readOnly && successMessage ? (
        <p className="form-success" role="status">
          {successMessage}
        </p>
      ) : null}

      {!readOnly ? (
        <div
          className={`attachment-dropzone${isDragging ? " is-dragging" : ""}${isUploading ? " is-uploading" : ""}`}
          onDragOver={handleDragOver}
          onDragEnter={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => {
            if (!isUploading) {
              inputRef.current?.click();
            }
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if ((event.key === "Enter" || event.key === " ") && !isUploading) {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          aria-label="拖拽文件到此处或点击选择多个附件上传"
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.txt"
            className="sr-only"
            onChange={handleFileInputChange}
            disabled={isUploading}
          />
          <div className="attachment-dropzone-content">
            <span className="attachment-dropzone-title">
              {isUploading ? uploadStatus || "正在上传附件..." : isDragging ? "松开鼠标即可开始上传" : "将文件拖拽至此处，或点击选择文件"}
            </span>
            <span className="attachment-dropzone-hint">支持一次选择或拖入多个文件自动逐个上传</span>
          </div>
          <button
            type="button"
            className="secondary-btn"
            disabled={isUploading}
            onClick={(event) => {
              event.stopPropagation();
              inputRef.current?.click();
            }}
          >
            {isUploading ? "上传中..." : "选择文件"}
          </button>
        </div>
      ) : null}

      {attachments.length > 0 ? (
        <ul className="attachment-list">
          {attachments.map((attachment) => {
            const previewable = canPreviewAttachment(attachment);
            const sizeText = formatFileSize(attachment.sizeBytes);
            const extBadge = fileExtensionBadge(attachment.fileName, attachment.contentType);
            const previewHref = `/api/attachments/${encodeURIComponent(attachment.id)}`;
            const downloadHref = `${previewHref}?download=1`;

            return (
              <li key={attachment.id}>
                <div className="attachment-item-info">
                  <span className="attachment-ext">{extBadge}</span>
                  <div className="attachment-item-meta">
                    {previewable ? (
                      <a
                        className="attachment-name-link"
                        href={previewHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`在线预览 ${attachment.fileName}`}
                      >
                        {attachment.fileName}
                      </a>
                    ) : (
                      <a
                        className="attachment-name-link"
                        href={downloadHref}
                        title={`下载 ${attachment.fileName}`}
                      >
                        {attachment.fileName}
                      </a>
                    )}
                    {sizeText ? <small className="tabular-nums">{sizeText}</small> : null}
                  </div>
                </div>
                <div className="attachment-item-actions">
                  {previewable ? (
                    <a
                      className="attachment-action-link"
                      href={previewHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      预览
                    </a>
                  ) : null}
                  <a className="attachment-action-link" href={downloadHref}>
                    下载
                  </a>
                  {!readOnly ? (
                    <button
                      type="button"
                      className="attachment-delete-btn"
                      disabled={deletingId === attachment.id}
                      onClick={() => void handleDelete(attachment)}
                    >
                      {deletingId === attachment.id ? "删除中..." : "删除"}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty-state">暂无附件。</p>
      )}
    </section>
  );
}
