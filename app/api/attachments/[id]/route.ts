import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { deleteDocumentAttachment, downloadDocumentAttachmentContent } from "@/lib/attachment-persistence";
import { getCurrentSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const INLINE_PREVIEW_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
]);

function encodeContentDisposition(disposition: "inline" | "attachment", fileName: string) {
  const asciiFallback = fileName.replace(/[^\x20-\x7e]+/g, "_").replace(/["\\]/g, "_") || "attachment";
  const encodedUtf8 = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getCurrentSession();
  if (!session.user) {
    return NextResponse.json({ ok: false, error: "请先登录" }, { status: 401 });
  }

  const { id } = await context.params;
  const forceDownload = new URL(request.url).searchParams.get("download") === "1";
  const result = await downloadDocumentAttachmentContent(await createSupabaseServerClient(), session.user.id, id);

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  const canInline = !forceDownload && INLINE_PREVIEW_MIME_TYPES.has(result.contentType);
  const disposition = canInline ? "inline" : "attachment";
  const contentType = result.contentType === "text/plain" ? "text/plain; charset=utf-8" : result.contentType;
  const buffer = Buffer.from(await result.blob.arrayBuffer());

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": encodeContentDisposition(disposition, result.fileName),
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "private, no-store",
    },
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getCurrentSession();
  if (!session.user) {
    return NextResponse.json({ ok: false, error: "请先登录" }, { status: 401 });
  }

  const { id } = await context.params;
  const client = await createSupabaseServerClient();
  const { data: attRow } = await client.from("attachments").select("document_id").eq("id", id).maybeSingle();
  if (attRow?.document_id) {
    const { data: docRow } = await client.from("documents").select("status,creator_id").eq("id", attRow.document_id).maybeSingle();
    const editableStatuses = new Set(["draft", "withdrawn", "rejected"]);
    if (!docRow || !editableStatuses.has(String(docRow.status)) || docRow.creator_id !== session.user.id) {
      return NextResponse.json({ ok: false, error: "公文已提交审批，当前为只读状态，如需删除附件请先撤回" }, { status: 403 });
    }
  }

  const result = await deleteDocumentAttachment(client, session.user.id, id);

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  revalidatePath(`/documents/${result.documentId}`);
  return NextResponse.json(result);
}
