import Link from "next/link";
import { redirect } from "next/navigation";
import { FilterableDraftDocumentsList } from "@/components/filterable-document-list";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { submitDocumentDraftAction } from "@/lib/document-actions";
import { listDraftDocuments, loadDocumentTemplateMap } from "@/lib/document-queries";
import { hasPermission, roleLabels } from "@/lib/permissions";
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

  const supabase = await createSupabaseServerClient();
  const items = await listDraftDocuments(supabase, session.user.id);
  const templateMap = await loadDocumentTemplateMap(
    supabase,
    items.map((item) => item.id),
  );
  const canCreate = hasPermission(session.user, "document:create");

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/documents/drafts" />
      <section className="workbench document-page" aria-labelledby="drafts-title">
        <header className="page-header">
          <div>
            <h1 id="drafts-title">草稿箱</h1>
            <p className="intro">草稿箱只展示当前登录用户保存或撤回后的真实公文，支持关键词与多维筛选。</p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
            {canCreate ? (
              <Link className="inline-action-btn" href="/documents/new">
                + 起草公文
              </Link>
            ) : null}
          </div>
        </header>
        {params?.error ? <p className="form-error" role="alert">提交草稿失败：{params.error}</p> : null}
        <FilterableDraftDocumentsList
          items={items}
          templateMap={templateMap}
          submitAction={submitDraftFormAction}
        />
      </section>
    </main>
  );
}
