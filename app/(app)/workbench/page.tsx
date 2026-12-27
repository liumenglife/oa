import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { markNotificationReadAction } from "@/lib/document-actions";
import { documentUrgencyLabel, listMyDocuments, listTodoApprovalTasks } from "@/lib/document-queries";
import { extractNotificationDocumentTitle, formatNotification, listCurrentUserNotifications } from "@/lib/notifications";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUserWorkbenchSummary } from "@/lib/workbench-queries";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "通知查询失败";
}

const countLinks = [
  { key: "todo", label: "待办事项", href: "/tasks/todo" },
  { key: "done", label: "已办事项", href: "/tasks/done" },
  { key: "mine", label: "我发起的", href: "/documents/mine" },
  { key: "drafts", label: "草稿箱", href: "/documents/drafts" },
] as const;

export default async function WorkbenchPage() {
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">当前没有有效会话，工作台不会默认按员工身份开放业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  const [counts, todoTasks, myDocuments] = await Promise.all([
    getCurrentUserWorkbenchSummary(supabase, session.user.id),
    listTodoApprovalTasks(supabase, session.user.id),
    listMyDocuments(supabase, session.user.id),
  ]);
  const recentMyDocuments = myDocuments.slice(0, 5);
  const activeTaskIds = new Set(todoTasks.map((task) => task.id));
  let notices: Awaited<ReturnType<typeof listCurrentUserNotifications>> = [];
  let notificationError = "";

  try {
    const rawNotices = await listCurrentUserNotifications(supabase, session.user.id);
    notices = rawNotices.filter((notice) => {
      if (notice.title === "公文已撤回") {
        return false;
      }
      if (notice.approvalTaskId && !activeTaskIds.has(notice.approvalTaskId)) {
        return false;
      }
      return true;
    });
  } catch (error) {
    notificationError = errorMessage(error);
  }

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/workbench" />
      <section className="workbench document-page" aria-labelledby="workbench-title">
        <header className="page-header">
          <div>
            <h1 id="workbench-title">工作台</h1>
            <p className="intro">
              当前展示 {session.user.name} 在真实业务数据中的待办、已办、我发起和草稿统计。
            </p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
            <Link className="inline-action-btn" href="/documents/new">
              + 起草公文
            </Link>
          </div>
        </header>
        <div className="summary-grid four-up">
          {countLinks.map((card) => (
            <Link className="summary-card summary-link" href={card.href} key={card.key}>
              <span>{card.label}</span>
              <strong>{counts[card.key]}</strong>
              <p>查看当前账号可访问的真实业务记录</p>
            </Link>
          ))}
        </div>
        <section className="list-panel" aria-labelledby="workbench-todo-title">
          <div className="attachment-header">
            <h2 id="workbench-todo-title">待我审批</h2>
            <Link className="text-action" href="/tasks/todo">
              查看全部待办
            </Link>
          </div>
          {todoTasks.length === 0 ? (
            <p className="empty-state">当前暂无到达您节点、需要审批的公文。</p>
          ) : (
            <ul className="item-list">
              {todoTasks.map((task) => (
                <li key={task.id}>
                  <strong>
                    <Link className="item-title-link" href={`/documents/${task.documentId}`}>
                      {task.title}
                    </Link>
                  </strong>
                  <div className="item-meta-row">
                    <span className="badge badge-accent">{task.currentStep}</span>
                    <span className="badge badge-warning">{documentStatusLabels[task.status]}</span>
                    <span className="badge badge-neutral">{documentUrgencyLabel(task.urgency)}</span>
                  </div>
                  <small>发起人：{task.creatorName} · 提交时间：{task.handledAt}</small>
                  <div className="form-actions">
                    <Link className="text-action" href={`/documents/${task.documentId}`}>
                      查看详情并审批
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        {recentMyDocuments.length > 0 ? (
          <section className="list-panel" aria-labelledby="workbench-mine-title">
            <div className="attachment-header">
              <h2 id="workbench-mine-title">我发起的公文</h2>
              <Link className="text-action" href="/documents/mine">
                查看全部
              </Link>
            </div>
            <ul className="item-list">
              {recentMyDocuments.map((doc) => (
                <li key={doc.id}>
                  <strong>
                    <Link className="item-title-link" href={`/documents/${doc.id}`}>
                      {doc.title}
                    </Link>
                  </strong>
                  <div className="item-meta-row">
                    <span className="badge badge-neutral">{doc.currentStep}</span>
                    <span className={doc.status === "approved" ? "badge badge-success" : "badge badge-accent"}>
                      {documentStatusLabels[doc.status]}
                    </span>
                    <span className="badge badge-neutral">{documentUrgencyLabel(doc.urgency)}</span>
                  </div>
                  <small>更新时间：{doc.updatedAt}</small>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className="list-panel" aria-labelledby="notice-title">
          <h2 id="notice-title">站内通知</h2>
          {notificationError ? <p className="form-error" role="alert">通知加载失败：{notificationError}</p> : null}
          {notices.length === 0 && !notificationError ? (
            <p className="empty-state">暂无当前用户真实收到的最新站内通知。</p>
          ) : (
            <ul className="item-list">
              {notices.map((notice) => {
                const displayTitle = extractNotificationDocumentTitle(notice);
                return (
                  <li key={notice.id}>
                    <div className="item-meta-row">
                      <strong>
                        {notice.documentId ? (
                          <Link className="item-title-link" href={`/documents/${notice.documentId}`}>
                            {displayTitle}
                          </Link>
                        ) : (
                          displayTitle
                        )}
                      </strong>
                      <span className="badge badge-neutral">{formatNotification(notice)}</span>
                      <span className={notice.read ? "badge badge-neutral" : "badge badge-accent"}>
                        {notice.read ? "已读" : "未读"}
                      </span>
                    </div>
                    <span>{notice.body}</span>
                    <small>{notice.createdAt}</small>
                    <div className="form-actions">
                      {notice.documentId ? (
                        <Link className="text-action" href={`/documents/${notice.documentId}`}>
                          查看公文
                        </Link>
                      ) : null}
                      {!notice.read ? (
                        <form action={markNotificationReadAction}>
                          <input type="hidden" name="notificationId" value={notice.id} />
                          <button type="submit" className="inline-action-btn subtle-btn">
                            标为已读
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </section>
    </main>
  );
}
