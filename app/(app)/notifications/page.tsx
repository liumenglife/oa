import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { formatNotification, listCurrentUserNotifications } from "@/lib/notifications";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "通知查询失败";
}

export default async function NotificationsPage() {
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到站内通知。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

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
      <section className="workbench document-page" aria-labelledby="notifications-title">
        <p className="eyebrow">Notifications</p>
        <h1 id="notifications-title">消息通知</h1>
        <p className="intro">仅展示当前登录用户真实收到的站内通知。</p>
        {notificationError ? <p className="form-error" role="alert">通知加载失败：{notificationError}</p> : null}
        <ul className="item-list">
          {notices.map((notice) => (
            <li key={notice.id}>
              <strong>{formatNotification(notice)}</strong>
              <span>{notice.body}</span>
              <small>{notice.read ? "已读" : "未读"} · {notice.createdAt}</small>
              {notice.documentId ? <Link className="text-action" href={`/documents/${notice.documentId}`}>查看公文</Link> : null}
            </li>
          ))}
        </ul>
        {notices.length === 0 ? <p className="empty-state">当前用户暂无站内通知。</p> : null}
      </section>
    </main>
  );
}
