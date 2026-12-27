import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { BpmWorkflowDesigner } from "@/components/bpm-workflow-designer";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createStarterWorkflowGraph, loadOrgDirectory } from "@/lib/workflow-templates";

export default async function NewWorkflowTemplatePage() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_workflows")) {
    notFound();
  }

  const directory = await loadOrgDirectory(await createSupabaseServerClient());

  return (
    <AdminShell user={session.user} currentPath="/admin/workflows">
      <BpmWorkflowDesigner
        mode="create"
        initialKey=""
        initialName=""
        initialDescription=""
        initialVersion={1}
        initialIsActive={true}
        initialFields={[]}
        initialGraph={createStarterWorkflowGraph()}
        directory={directory}
      />
    </AdminShell>
  );
}
