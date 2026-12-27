import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { BpmWorkflowDesigner } from "@/components/bpm-workflow-designer";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getWorkflowTemplateById, loadOrgDirectory } from "@/lib/workflow-templates";

type EditWorkflowTemplatePageProps = {
  params: Promise<{ id: string }>;
};

export default async function EditWorkflowTemplatePage({ params }: EditWorkflowTemplatePageProps) {
  const [{ id }, session] = await Promise.all([params, getCurrentSession()]);
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_workflows")) {
    notFound();
  }

  const client = await createSupabaseServerClient();
  const [template, directory] = await Promise.all([
    getWorkflowTemplateById(client, id),
    loadOrgDirectory(client),
  ]);

  if (!template) {
    notFound();
  }

  return (
    <AdminShell user={session.user} currentPath="/admin/workflows">
      <BpmWorkflowDesigner
        mode="edit"
        templateId={template.id}
        initialKey={template.key}
        initialName={template.name}
        initialDescription={template.description}
        initialFlowMode={template.flowMode}
        initialVersion={template.version}
        initialIsActive={template.isActive}
        initialFields={template.fields}
        initialGraph={template.workflowGraph}
        directory={directory}
      />
    </AdminShell>
  );
}
