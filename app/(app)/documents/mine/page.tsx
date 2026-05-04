import Link from "next/link";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { documentStatusLabels } from "@/lib/approval";
import { withdrawSubmittedDocumentAction } from "@/lib/document-actions";
import { listMyDocuments } from "@/lib/document-queries";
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
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到我发起的业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = await listMyDocuments(await createSupabaseServerClient(), session.user.id);

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} />
      <section className="workbench document-page" aria-labelledby="mine-title">
        <p className="eyebrow">My Documents</p>
        <h1 id="mine-title">我发起的</h1>
        <p className="intro">只展示当前登录用户真实发起的公文，并允许在部门主管处理前撤回。</p>
        {params?.error ? <p className="form-error" role="alert">撤回失败：{params.error}</p> : null}
        <ul className="item-list">
          {items.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <span>{item.currentStep} · {documentStatusLabels[item.status]}</span>
              <small>{item.creatorName} · {item.updatedAt}</small>
              <Link className="text-action" href={`/documents/${item.id}`}>查看详情</Link>
              {item.canWithdraw ? (
                <form action={withdrawDocumentFormAction}>
                  <input type="hidden" name="documentId" value={item.id} />
                  <button type="submit">撤回</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        {items.length === 0 ? <p className="empty-state">当前用户暂无我发起的公文。</p> : null}
      </section>
    </main>
  );
}
