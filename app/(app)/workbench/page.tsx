import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { formatNotification, listCurrentUserNotifications } from "@/lib/notifications";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { visibleWorkbenchItems, workbenchCounts } from "@/lib/workbench";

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
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">当前没有有效会话，工作台不会默认按员工身份开放业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = visibleWorkbenchItems(session.user);
  const counts = workbenchCounts(items);
  let notices: Awaited<ReturnType<typeof listCurrentUserNotifications>> = [];
  let notificationError = "";

  try {
    notices = await listCurrentUserNotifications(await createSupabaseServerClient(), session.user.id);
  } catch (error) {
    notificationError = errorMessage(error);
  }

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} />
      <section className="workbench document-page" aria-labelledby="workbench-title">
        <p className="eyebrow">Role-aware Workbench</p>
        <h1 id="workbench-title">工作台</h1>
        <p className="intro">
          当前使用本地 demo 数据展示 {session.user.name} 可见的待办、已办、我发起和草稿统计，不代表真实数据库查询已完成。
        </p>
        <div className="summary-grid four-up">
          {countLinks.map((card) => (
            <Link className="summary-card summary-link" href={card.href} key={card.key}>
              <span>{card.label}</span>
              <strong>{counts[card.key]}</strong>
              <p>查看当前角色可访问的本地模拟数据</p>
            </Link>
          ))}
        </div>
        <section className="list-panel" aria-labelledby="notice-title">
          <h2 id="notice-title">站内通知</h2>
          {notificationError ? <p className="form-error" role="alert">通知加载失败：{notificationError}</p> : null}
          {notices.length === 0 && !notificationError ? (
            <p className="empty-state">暂无当前用户真实收到的最新站内通知。</p>
          ) : (
            <ul className="item-list">
              {notices.map((notice) => (
                <li key={notice.id}>
                  <strong>{formatNotification(notice)}</strong>
                  <span>{notice.body}</span>
                  <small>{notice.createdAt}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </section>
    </main>
  );
}
