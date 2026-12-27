import { Sidebar } from "@/components/sidebar";
import { DocumentForm } from "@/components/document-form";
import { getCurrentSession } from "@/lib/auth";
import { requireAuthenticatedRole } from "@/lib/document-access";

type NewDocumentPageProps = {
  searchParams?: Promise<{ error?: string }>;
};

export default async function NewDocumentPage({ searchParams }: NewDocumentPageProps) {
  const params = await searchParams;
  const session = await getCurrentSession();
  const role = requireAuthenticatedRole(session);

  return (
    <main className="app-shell">
      <Sidebar role={role} />
      <section className="workbench document-page" aria-labelledby="new-document-title">
        <p className="eyebrow">General OA Document</p>
        <h1 id="new-document-title">起草通用公文</h1>
        <p className="intro">
          填写通用 OA 公文内容后保存为当前登录用户的真实草稿，再到草稿箱提交审批。
        </p>
        <DocumentForm error={params?.error} />
      </section>
    </main>
  );
}
