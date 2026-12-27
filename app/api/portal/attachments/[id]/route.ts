import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const session = await getCurrentSession();
  if (!session.user) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();

  // RLS 策略 current_user_can_read_document_attachments 自动校验发布可见范围与参与者权限
  const { data: row, error } = await supabase
    .from("attachments")
    .select("bucket,object_path,file_name,content_type")
    .eq("id", id)
    .maybeSingle();

  if (error || !row) {
    return NextResponse.json({ error: "无权下载或附件不存在" }, { status: 404 });
  }

  const bucketName = row.bucket || "oa-attachments";
  const downloadRes = await supabase.storage.from(bucketName).download(row.object_path);
  if (downloadRes.error || !downloadRes.data) {
    return NextResponse.json({ error: "附件读取失败" }, { status: 502 });
  }

  const encodedName = encodeURIComponent(row.file_name || "attachment");
  return new NextResponse(downloadRes.data, {
    status: 200,
    headers: {
      "Content-Type": row.content_type || "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "private, no-store",
    },
  });
}
