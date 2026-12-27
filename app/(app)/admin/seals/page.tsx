import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { AdminSealsManager } from "@/components/admin-seals-manager";
import { getCurrentSession } from "@/lib/auth";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import { hasPermission } from "@/lib/permissions";
import { listOrgSeals, listSealUsages } from "@/lib/seals";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

export default async function AdminSealsPage() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_seals")) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const [seals, usages, directory] = await Promise.all([
    listOrgSeals(supabase),
    listSealUsages(supabase, { limit: 30 }),
    loadOrgDirectory(supabase),
  ]);

  const flatOrgNodes = flattenOrgTree(buildOrgTree(directory.departments));
  const deptNameById = new Map(flatOrgNodes.map((node) => [node.id, node.name]));
  const positionNameById = new Map(directory.positions.map((pos) => [pos.id, pos.name]));

  return (
    <AdminShell user={session.user} currentPath="/admin/seals">
      <header className="page-header">
        <div>
          <h1>印章管理中心</h1>
          <p className="intro">
            支持按企业组织树一键生成各机构与部门标准电子公章、自定义业务专用章与授权范围，并全量留痕用印台账。
          </p>
        </div>
      </header>

      <AdminSealsManager
        seals={seals}
        usages={usages}
        departments={flatOrgNodes.map((node) => ({
          id: node.id,
          name: node.name,
          pathLabel: node.pathLabel,
          parentId: node.parentId,
          orgType: node.orgType,
        }))}
        profiles={directory.profiles.map((p) => ({
          id: p.id,
          name: p.name,
          email: p.email ?? "",
          departmentName: p.departmentId ? (deptNameById.get(p.departmentId) ?? "") : "",
          positionNames: (p.positionIds ?? [])
            .map((pid) => positionNameById.get(pid))
            .filter((name): name is string => Boolean(name)),
        }))}
      />
    </AdminShell>
  );
}
