import { NextResponse } from "next/server";
import {
  buildAuditLogsCsv,
  listAuditLogs,
  type AuditCategory,
} from "@/lib/audit-queries";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  if (!hasPermission(session.user, "admin:view_audit")) {
    return NextResponse.json({ error: "缺少审计日志查阅权限" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const keyword = searchParams.get("keyword") || "";
  const category = (searchParams.get("category") || "all") as AuditCategory;
  const action = searchParams.get("action") || "";
  const actorId = searchParams.get("actorId") || "";
  const dateFrom = searchParams.get("dateFrom") || "";
  const dateTo = searchParams.get("dateTo") || "";

  try {
    const supabase = await createSupabaseServerClient();
    const result = await listAuditLogs(supabase, {
      keyword,
      category,
      action,
      actorId,
      dateFrom,
      dateTo,
      page: 1,
      pageSize: 2000,
    });

    const csv = buildAuditLogsCsv(result.items);
    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="oa-audit-logs-${today}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "导出审计日志失败" },
      { status: 500 },
    );
  }
}
