import { Sidebar } from "@/components/sidebar";
import { DocumentForm } from "@/components/document-form";
import { getCurrentSession } from "@/lib/auth";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { roleLabels } from "@/lib/permissions";

type NewDocumentPageProps = {
  searchParams?: Promise<{ error?: string }>;
};

export default async function NewDocumentPage({ searchParams }: NewDocumentPageProps) {
  const params = await searchParams;
  const session = await getCurrentSession();
  const role = requireAuthenticatedRole(session);

  return (
    <main className="app-shell">
      <Sidebar role={role} user={session.user} currentPath="/documents/new" />
      <section className="workbench document-page" aria-labelledby="new-document-title">
        <header className="page-header">
          <div>
            <p className="eyebrow">General OA Document</p>
            <h1 id="new-document-title">起草通用公文</h1>
            <p className="intro">
              填写公文标题、正文与紧急程度后保存为草稿，系统将自动跳转至详情页以便上传附件或提交审批。
            </p>
          </div>
          {session.user ? (
            <div className="page-header-actions">
              <span className="identity-pill">
                当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
              </span>
            </div>
          ) : null}
        </header>
        <DocumentForm error={params?.error} />
      </section>
    </main>
  );
}
