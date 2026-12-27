import Link from "next/link";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { submitDocumentDraftAction } from "@/lib/document-actions";
import { documentStatusLabels } from "@/lib/approval";
import { listDraftDocuments } from "@/lib/document-queries";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function submitDraftFormAction(formData: FormData) {
  "use server";

  const result = await submitDocumentDraftAction(formData);
  if (!result.ok) {
    redirect(`/documents/drafts?error=${encodeURIComponent(result.error)}`);
  }
}

type DraftDocumentsPageProps = {
  searchParams?: Promise<{ error?: string }>;
};

export default async function DraftDocumentsPage({ searchParams }: DraftDocumentsPageProps) {
  const params = await searchParams;
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到草稿箱业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = await listDraftDocuments(await createSupabaseServerClient(), session.user.id);

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/documents/drafts" />
      <section className="workbench document-page" aria-labelledby="drafts-title">
        <header className="page-header">
          <div>
            <h1 id="drafts-title">草稿箱</h1>
            <p className="intro">草稿箱只展示当前登录用户保存或撤回后的真实公文。</p>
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
        {params?.error ? <p className="form-error" role="alert">提交草稿失败：{params.error}</p> : null}
        <ul className="item-list">
          {items.map((item) => (
            <li key={item.id}>
              <strong>
                <Link className="item-title-link" href={`/documents/${item.id}`}>
                  {item.title}
                </Link>
              </strong>
              <div className="item-meta-row">
                {item.currentStep !== documentStatusLabels[item.status] ? (
                  <span className="badge badge-neutral">{item.currentStep}</span>
                ) : null}
                <span className="badge badge-accent">{documentStatusLabels[item.status]}</span>
              </div>
              <small>发起人：{item.creatorName} · 更新时间：{item.updatedAt}</small>
              <div className="form-actions">
                <Link className="text-action" href={`/documents/${item.id}`}>查看详情</Link>
                {item.canSubmit ? (
                  <form action={submitDraftFormAction}>
                    <input type="hidden" name="documentId" value={item.id} />
                    <button type="submit" className="inline-action-btn">提交审批</button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {items.length === 0 ? <p className="empty-state">当前用户暂无草稿。</p> : null}
      </section>
    </main>
  );
}
