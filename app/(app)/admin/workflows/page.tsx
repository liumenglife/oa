import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toggleWorkflowTemplateAction } from "@/lib/workflow-template-actions";
import { listWorkflowTemplates, workflowFlowModeLabels } from "@/lib/workflow-templates";

type AdminWorkflowsPageProps = {
  searchParams?: Promise<{ error?: string; notice?: string }>;
};

export default async function AdminWorkflowsPage({ searchParams }: AdminWorkflowsPageProps) {
  const [session, params] = await Promise.all([getCurrentSession(), searchParams]);
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_workflows")) {
    notFound();
  }

  const templates = await listWorkflowTemplates(await createSupabaseServerClient());

  const handleToggle = async (formData: FormData) => {
    "use server";

    const result = await toggleWorkflowTemplateAction(formData);
    if (!result.ok) {
      redirect(`/admin/workflows?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/workflows?notice=updated");
  };

  return (
    <AdminShell user={session.user} currentPath="/admin/workflows">
      <header className="page-header">
        <div>
          <h1>BPM 流程设计中心</h1>
          <p className="intro">
            使用图形化拖拽连线画布配置企业审批流，支持串行、并行、会签、条件分支、并行汇合、自动抄送与组织树动态寻人。
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="inline-action-btn" href="/admin/workflows/new">
            + 新建业务流程
          </Link>
        </div>
      </header>

      {params?.error ? (
        <p className="form-error" role="alert">
          操作失败：{params.error}
        </p>
      ) : null}
      {params?.notice === "updated" ? (
        <p className="form-success" role="status">
          流程模板状态已更新。
        </p>
      ) : null}

      <section className="list-panel" aria-labelledby="workflow-list-title">
        <h2 id="workflow-list-title">已配置的业务流程模板（{templates.length}）</h2>
        <ul className="item-list">
          {templates.map((tpl) => {
            const approvalNodeCount = tpl.workflowGraph.nodes.filter(
              (n) => n.type === "approval",
            ).length;
            const conditionNodeCount = tpl.workflowGraph.nodes.filter(
              (n) => n.type === "condition",
            ).length;

            return (
              <li key={tpl.id}>
                <div className="workflow-list-row">
                  <div className="workflow-list-info">
                    <strong>{tpl.name}</strong>
                    <div className="item-meta-row">
                      <span className="badge badge-neutral">标识：{tpl.key}</span>
                      <span
                        className={
                          tpl.flowMode === "free_flow"
                            ? "badge badge-accent"
                            : "badge badge-neutral"
                        }
                      >
                        {workflowFlowModeLabels[tpl.flowMode]}
                      </span>
                      <span className="badge badge-accent">版本 v{tpl.version}</span>
                      <span className="badge badge-neutral">
                        {tpl.workflowGraph.nodes.length} 节点 / {approvalNodeCount} 审批
                        {conditionNodeCount > 0 ? ` / ${conditionNodeCount} 条件分支` : ""}
                      </span>
                      <span className="badge badge-neutral">
                        业务表单字段：{tpl.fields.length} 项
                      </span>
                      <span className={tpl.isActive ? "badge badge-success" : "badge badge-danger"}>
                        {tpl.isActive ? "已启用" : "已停用"}
                      </span>
                    </div>
                    {tpl.description ? <p className="item-note">{tpl.description}</p> : null}
                    <small>最近更新：{tpl.updatedAt}</small>
                  </div>

                  <div className="workflow-list-actions">
                    <Link className="inline-action-btn" href={`/admin/workflows/${tpl.id}`}>
                      打开画布设计
                    </Link>
                    {tpl.key !== "general_document" ? (
                      <form action={handleToggle}>
                        <input type="hidden" name="templateId" value={tpl.id} />
                        <input
                          type="hidden"
                          name="nextActive"
                          value={tpl.isActive ? "false" : "true"}
                        />
                        <button type="submit" className="secondary-btn">
                          {tpl.isActive ? "停用" : "启用"}
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </AdminShell>
  );
}
