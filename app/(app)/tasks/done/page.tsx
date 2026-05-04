import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { documentUrgencyLabel, listDoneApprovalTasks } from "@/lib/document-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function DoneTasksPage() {
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <p className="eyebrow">Authentication Required</p>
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
      <Sidebar role={session.user.role} />
      <section className="workbench document-page" aria-labelledby="done-title">
        <p className="eyebrow">Completed Tasks</p>
        <h1 id="done-title">已办事项</h1>
        <p className="intro">仅展示当前用户已经通过或驳回的真实审批任务。</p>
        <ul className="item-list">
          {items.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <span>{item.currentStep} · {documentStatusLabels[item.status]} · {documentUrgencyLabel(item.urgency)}</span>
              <small>{item.creatorName} · {item.decision} · {item.handledAt}</small>
              {item.decision === "rejected" ? (
                <p className="item-note">已驳回到起草，发起人重新编辑后可再次提交</p>
              ) : (
                <Link className="text-action" href={`/documents/${item.documentId}`}>查看详情</Link>
              )}
            </li>
          ))}
        </ul>
        {items.length === 0 ? <p className="empty-state">当前用户暂无已办。</p> : null}
      </section>
    </main>
  );
}
