import Link from "next/link";
import { redirect } from "next/navigation";
import { FilterableMyDocumentsList } from "@/components/filterable-document-list";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { withdrawSubmittedDocumentAction } from "@/lib/document-actions";
import { listMyDocuments, loadDocumentTemplateMap } from "@/lib/document-queries";
import { hasPermission, roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function withdrawDocumentFormAction(formData: FormData) {
  "use server";

  const result = await withdrawSubmittedDocumentAction(formData);
  if (!result.ok) {
    redirect(`/documents/mine?error=${encodeURIComponent(result.error)}`);
  }
}

type MyDocumentsPageProps = {
  searchParams?: Promise<{ error?: string }>;
};

export default async function MyDocumentsPage({ searchParams }: MyDocumentsPageProps) {
  const params = await searchParams;
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到我发起的业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  const items = await listMyDocuments(supabase, session.user.id);
  const templateMap = await loadDocumentTemplateMap(
    supabase,
    items.map((item) => item.id),
  );
  const canCreate = hasPermission(session.user, "document:create");

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/documents/mine" />
      <section className="workbench document-page" aria-labelledby="mine-title">
        <header className="page-header">
          <div>
            <h1 id="mine-title">我发起的</h1>
            <p className="intro">只展示当前登录用户真实发起的公文，支持多维筛选、催办及部门审批前撤回。</p>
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
        {params?.error ? <p className="form-error" role="alert">撤回失败：{params.error}</p> : null}
        <FilterableMyDocumentsList
          items={items}
          templateMap={templateMap}
          withdrawAction={withdrawDocumentFormAction}
        />
      </section>
    </main>
  );
}
