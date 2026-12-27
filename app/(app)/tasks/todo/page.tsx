import Link from "next/link";
import { redirect } from "next/navigation";
import { FilterableTodoTasksList } from "@/components/filterable-document-list";
import { Sidebar } from "@/components/sidebar";
import { approveDocumentTaskAction, rejectDocumentTaskAction } from "@/lib/document-actions";
import { getCurrentSession } from "@/lib/auth";
import { listTodoApprovalTasks, loadDocumentTemplateMap } from "@/lib/document-queries";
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

  const supabase = await createSupabaseServerClient();
  const items = await listTodoApprovalTasks(supabase, session.user.id);
  const templateMap = await loadDocumentTemplateMap(
    supabase,
    items.map((item) => item.documentId),
  );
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
            <p className="intro">仅展示分配给当前用户且尚未处理的真实审批任务，支持按关键词、紧急程度与模板筛选。</p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
          </div>
        </header>
        {params?.error ? <p className="form-error" role="alert">审批处理失败：{params.error}</p> : null}
        <FilterableTodoTasksList
          items={items}
          templateMap={templateMap}
          approveAction={approveTask}
          rejectAction={rejectTask}
        />
      </section>
    </main>
  );
}
