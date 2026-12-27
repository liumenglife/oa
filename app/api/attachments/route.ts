import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { uploadDocumentAttachment } from "@/lib/attachment-persistence";
import { getCurrentSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session.user) {
    return NextResponse.json({ ok: false, error: "请先登录" }, { status: 401 });
  }

  const formData = await request.formData();
  const documentId = typeof formData.get("documentId") === "string" ? String(formData.get("documentId")).trim() : "";
  const fileEntries = [
    ...formData.getAll("files"),
    ...formData.getAll("file"),
  ].filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (!documentId) {
    return NextResponse.json({ ok: false, error: "公文不能为空" }, { status: 400 });
  }
  if (fileEntries.length === 0) {
    return NextResponse.json({ ok: false, error: "请选择要上传的附件" }, { status: 400 });
  }

  const client = await createSupabaseServerClient();
  const { data: docRow } = await client.from("documents").select("status,creator_id").eq("id", documentId).maybeSingle();
  const editableStatuses = new Set(["draft", "withdrawn", "rejected"]);
  if (!docRow || !editableStatuses.has(String(docRow.status)) || docRow.creator_id !== session.user.id) {
    return NextResponse.json({ ok: false, error: "公文已提交审批，当前为只读状态，如需修改附件请先撤回" }, { status: 403 });
  }

  const uploaded: { id: string; fileName: string; contentType: string; sizeBytes: number }[] = [];
  const errors: { fileName: string; error: string }[] = [];

  for (const file of fileEntries) {
    const result = await uploadDocumentAttachment(client, session.user.id, documentId, file);
    if (result.ok) {
      uploaded.push({
        id: result.attachmentId,
        fileName: file.name.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[\\/]+/g, "-").trim() || "attachment",
        contentType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      });
    } else {
      errors.push({ fileName: file.name, error: result.error });
    }
  }

  if (uploaded.length > 0) {
    revalidatePath(`/documents/${documentId}`);
  }

  if (uploaded.length === 0) {
    return NextResponse.json(
      { ok: false, error: errors.map((item) => `${item.fileName}：${item.error}`).join("；"), errors },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true, uploaded, errors });
}
