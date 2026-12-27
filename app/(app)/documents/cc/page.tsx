import Link from "next/link";
import { redirect } from "next/navigation";
import { FilterableCcDocumentsList } from "@/components/filterable-document-list";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { listCcDocuments } from "@/lib/cc-remind";
import { markDocumentCcReadAction } from "@/lib/document-actions";
import { loadDocumentTemplateMap } from "@/lib/document-queries";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type CcDocumentsPageProps = {
  searchParams?: Promise<{ error?: string; notice?: string }>;
};

export default async function CcDocumentsPage({ searchParams }: CcDocumentsPageProps) {
  const [session, params] = await Promise.all([getCurrentSession(), searchParams]);

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到抄送公文列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  const items = await listCcDocuments(supabase, session.user.id);
  const templateMap = await loadDocumentTemplateMap(
    supabase,
    items.map((item) => item.documentId),
  );
  const unreadCount = items.filter((item) => !item.read).length;

  const handleMarkRead = async (formData: FormData) => {
    "use server";

    const result = await markDocumentCcReadAction(formData);
    if (!result.ok) {
      redirect(`/documents/cc?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/documents/cc?notice=read");
  };

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/documents/cc" />
      <section className="workbench document-page" aria-labelledby="cc-title">
        <header className="page-header">
          <div>
            <h1 id="cc-title">抄送我的</h1>
            <p className="intro">
              展示流程自动抄送或同事手动抄送给您的公文（只读查阅），当前共 {items.length} 份，未阅 {unreadCount} 份。
            </p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
          </div>
        </header>

        {params?.error ? (
          <p className="form-error" role="alert">
            操作失败：{params.error}
          </p>
        ) : null}
        {params?.notice === "read" ? (
          <p className="form-success" role="status">
            已将该抄送公文标记为已阅。
          </p>
        ) : null}

        <FilterableCcDocumentsList
          items={items}
          templateMap={templateMap}
          markReadAction={handleMarkRead}
        />
      </section>
    </main>
  );
}
