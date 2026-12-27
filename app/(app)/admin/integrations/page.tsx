import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { AdminIntegrationsManager } from "@/components/admin-integrations-manager";
import { getCurrentSession } from "@/lib/auth";
import { listExternalIntegrationOverview } from "@/lib/integrations/admin";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listWorkflowTemplates } from "@/lib/workflow-templates";

export default async function AdminIntegrationsPage() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_integrations")) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const [overview, templates] = await Promise.all([
    listExternalIntegrationOverview(supabase),
    listWorkflowTemplates(supabase, { onlyActive: true }),
  ]);

  return (
    <AdminShell user={session.user} currentPath="/admin/integrations">
      <header className="page-header">
        <div>
          <h1>开放接口与外部系统集成</h1>
          <p className="intro">
            管理外部业务系统 API Key 凭证、模板授权白名单、幂等防重试发起接口，以及流程终审 Webhook 回调日志与重推。
          </p>
        </div>
      </header>

      <AdminIntegrationsManager
        clients={overview.clients}
        deliveries={overview.deliveries}
        templates={templates.map((t) => ({ key: t.key, name: t.name }))}
      />
    </AdminShell>
  );
}
