import Link from "next/link";
import { PortalHomeBoard } from "@/components/portal-home-board";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { listCcDocuments } from "@/lib/cc-remind";
import {
  listDoneApprovalTasks,
  listDraftDocuments,
  listMyDocuments,
  listTodoApprovalTasks,
} from "@/lib/document-queries";
import { hasPermission, roleLabels } from "@/lib/permissions";
import { listPublishedArticles } from "@/lib/portal";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function PortalHomePage() {
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">登录后可查看所属集团及子公司的红头文件、重要通知与个人办公待办。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  const profileId = session.user.id;
  const canPublish = hasPermission(session.user, "portal:publish");
  const canCreate = hasPermission(session.user, "document:create");

  const [articles, todoTasks, ccDocuments, doneTasks, myDocuments, draftDocuments] =
    await Promise.all([
      listPublishedArticles(supabase, { limit: 40 }).catch(() => []),
      listTodoApprovalTasks(supabase, profileId).catch(() => []),
      listCcDocuments(supabase, profileId).catch(() => []),
      listDoneApprovalTasks(supabase, profileId).catch(() => []),
      listMyDocuments(supabase, profileId).catch(() => []),
      listDraftDocuments(supabase, profileId).catch(() => []),
    ]);

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/home" />
      <section className="workbench document-page" aria-labelledby="portal-home-title">
        <header className="page-header">
          <div>
            <h1 id="portal-home-title">企业门户首页</h1>
            <p className="intro">
              聚合集团及子公司正式发布的红头文件、重要通知、集团新闻与您的个人办公待办。
            </p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
            <Link className="secondary-btn" href="/workbench">
              切换工作台
            </Link>
            {canCreate ? (
              <Link className="inline-action-btn" href="/documents/new">
                + 起草公文
              </Link>
            ) : null}
          </div>
        </header>

        <PortalHomeBoard
          isAdmin={canPublish}
          articles={articles}
          todoTasks={todoTasks}
          ccDocuments={ccDocuments}
          doneTasks={doneTasks}
          myDocuments={myDocuments}
          draftDocuments={draftDocuments}
        />
      </section>
    </main>
  );
}
