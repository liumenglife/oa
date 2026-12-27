import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { AdminAuditViewer } from "@/components/admin-audit-viewer";
import {
  auditCategoryLabels,
  listAuditActors,
  listAuditLogs,
  type AuditCategory,
} from "@/lib/audit-queries";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type AdminAuditPageProps = {
  searchParams?: Promise<{
    keyword?: string;
    category?: string;
    action?: string;
    actorId?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: string;
  }>;
};

export default async function AdminAuditPage({ searchParams }: AdminAuditPageProps) {
  const [session, params] = await Promise.all([getCurrentSession(), searchParams]);
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:view_audit")) {
    notFound();
  }

  const rawCategory = params?.category?.trim() ?? "all";
  const category: AuditCategory =
    rawCategory in auditCategoryLabels ? (rawCategory as AuditCategory) : "all";
  const parsedPage = Number.parseInt(params?.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const filters = {
    keyword: params?.keyword?.trim() ?? "",
    category,
    action: params?.action?.trim() ?? "",
    actorId: params?.actorId?.trim() ?? "",
    dateFrom: params?.dateFrom?.trim() ?? "",
    dateTo: params?.dateTo?.trim() ?? "",
  };

  const supabase = await createSupabaseServerClient();
  const [result, actors] = await Promise.all([
    listAuditLogs(supabase, { ...filters, page, pageSize: 25 }),
    listAuditActors(supabase),
  ]);

  return (
    <AdminShell user={session.user} currentPath="/admin/audit">
      <header className="page-header">
        <div>
          <h1>审计日志中心</h1>
          <p className="intro">
            全量追踪登录退出、公文起草提交、审批决策、门户红头发布、开放接口调用与组织权限变更，支持多维筛选与 CSV 合规导出。
          </p>
        </div>
      </header>

      <AdminAuditViewer
        items={result.items}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        totalPages={result.totalPages}
        actors={actors}
        filters={filters}
      />
    </AdminShell>
  );
}
