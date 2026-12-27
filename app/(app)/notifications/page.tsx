import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { markNotificationReadAction } from "@/lib/document-actions";
import { extractNotificationDocumentTitle, formatNotification, listCurrentUserNotifications } from "@/lib/notifications";
import { roleLabels } from "@/lib/permissions";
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
      <Sidebar role={session.user.role} user={session.user} currentPath="/notifications" />
      <section className="workbench document-page" aria-labelledby="notifications-title">
        <header className="page-header">
          <div>
            <h1 id="notifications-title">消息通知</h1>
            <p className="intro">仅展示当前登录用户真实收到的站内通知。</p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
          </div>
        </header>
        {notificationError ? <p className="form-error" role="alert">通知加载失败：{notificationError}</p> : null}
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
                  {notice.documentId ? <Link className="text-action" href={`/documents/${notice.documentId}`}>查看公文</Link> : null}
                  {!notice.read ? (
                    <form action={markNotificationReadAction}>
                      <input type="hidden" name="notificationId" value={notice.id} />
                      <button type="submit" className="inline-action-btn subtle-btn">标为已读</button>
                    </form>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {notices.length === 0 ? <p className="empty-state">当前用户暂无站内通知。</p> : null}
      </section>
    </main>
  );
}
