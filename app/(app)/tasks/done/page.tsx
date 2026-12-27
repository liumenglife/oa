import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { approvalDecisionLabel, documentUrgencyLabel, listDoneApprovalTasks } from "@/lib/document-queries";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function DoneTasksPage() {
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到已办业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = await listDoneApprovalTasks(await createSupabaseServerClient(), session.user.id);

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/tasks/done" />
      <section className="workbench document-page" aria-labelledby="done-title">
        <header className="page-header">
          <div>
            <h1 id="done-title">已办事项</h1>
            <p className="intro">仅展示当前用户已经通过或驳回的真实审批任务。</p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
          </div>
        </header>
        <ul className="item-list">
          {items.map((item) => (
            <li key={item.id}>
              <strong>
                <Link className="item-title-link" href={`/documents/${item.documentId}`}>
                  {item.title}
                </Link>
              </strong>
              <div className="item-meta-row">
                <span className="badge badge-accent">{item.currentStep}</span>
                <span className="badge badge-neutral">{documentStatusLabels[item.status]}</span>
                <span className="badge badge-neutral">{documentUrgencyLabel(item.urgency)}</span>
                <span
                  className={
                    item.decision === "rejected" || item.decision === "returned"
                      ? "badge badge-danger"
                      : item.decision === "transferred"
                        ? "badge badge-neutral"
                        : "badge badge-success"
                  }
                >
                  {approvalDecisionLabel(item.decision)}
                </span>
              </div>
              <small>发起人：{item.creatorName} · 处理时间：{item.handledAt}</small>
              {item.decision === "rejected" ? (
                <p className="item-note">已驳回到起草，发起人重新编辑后可再次提交</p>
              ) : (
                <div className="form-actions">
                  <Link className="text-action" href={`/documents/${item.documentId}`}>查看详情</Link>
                </div>
              )}
            </li>
          ))}
        </ul>
        {items.length === 0 ? <p className="empty-state">当前用户暂无已办。</p> : null}
      </section>
    </main>
  );
}
