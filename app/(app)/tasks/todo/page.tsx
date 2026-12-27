import Link from "next/link";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { approveDocumentTaskAction, rejectDocumentTaskAction } from "@/lib/document-actions";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { documentUrgencyLabel, listTodoApprovalTasks } from "@/lib/document-queries";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type TodoTasksPageProps = {
  searchParams?: Promise<{ error?: string }>;
};

export default async function TodoTasksPage({ searchParams }: TodoTasksPageProps) {
  const params = await searchParams;
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到待办业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = await listTodoApprovalTasks(await createSupabaseServerClient(), session.user.id);
  const approveTask = async (formData: FormData) => {
    "use server";

    const result = await approveDocumentTaskAction(formData);
    if (!result.ok) {
      redirect(`/tasks/todo?error=${encodeURIComponent(result.error)}`);
    }
  };
  const rejectTask = async (formData: FormData) => {
    "use server";

    const result = await rejectDocumentTaskAction(formData);
    if (!result.ok) {
      redirect(`/tasks/todo?error=${encodeURIComponent(result.error)}`);
    }
  };

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/tasks/todo" />
      <section className="workbench document-page" aria-labelledby="todo-title">
        <header className="page-header">
          <div>
            <h1 id="todo-title">待办事项</h1>
            <p className="intro">仅展示分配给当前用户且尚未处理的真实审批任务。</p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
          </div>
        </header>
        {params?.error ? <p className="form-error" role="alert">审批处理失败：{params.error}</p> : null}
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
                <span className="badge badge-warning">{documentStatusLabels[item.status]}</span>
                <span className="badge badge-neutral">{documentUrgencyLabel(item.urgency)}</span>
              </div>
              <small>发起人：{item.creatorName} · 提交时间：{item.handledAt}</small>
              <div className="approval-actions">
                <Link className="text-action" href={`/documents/${item.documentId}`}>查看详情</Link>
                <form action={approveTask}>
                  <input type="hidden" name="taskId" value={item.id} />
                  <button type="submit">通过</button>
                </form>
                <form action={rejectTask}>
                  <input type="hidden" name="taskId" value={item.id} />
                  <input name="comment" placeholder="填写驳回意见" required />
                  <button type="submit" className="danger-btn">驳回</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
        {items.length === 0 ? <p className="empty-state">当前用户暂无待办。</p> : null}
      </section>
    </main>
  );
}
