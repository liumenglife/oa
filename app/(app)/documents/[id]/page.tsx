import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApprovalPanel } from "@/components/approval-panel";
import { AttachmentManager } from "@/components/attachment-manager";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { submitDocumentDraftAction } from "@/lib/document-actions";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { approvalDecisionLabel, documentUrgencyLabel, getDocumentDetail } from "@/lib/document-queries";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type DocumentDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ error?: string; saved?: string }>;
};

export default async function DocumentDetailPage({ params: routeParams, searchParams }: DocumentDetailPageProps) {
  const [{ id }, session] = await Promise.all([routeParams, getCurrentSession()]);
  const params = await searchParams;
  const role = requireAuthenticatedRole(session);
  const profileId = session.user?.id;
  if (!profileId) {
    notFound();
  }
  const document = await getDocumentDetail(await createSupabaseServerClient(), id, profileId);

  if (!document) {
    notFound();
  }

  const submitFromDetailAction = async (formData: FormData) => {
    "use server";

    const result = await submitDocumentDraftAction(formData);
    if (!result.ok) {
      redirect(`/documents/${id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${id}`);
  };

  return (
    <main className="app-shell">
      <Sidebar role={role} user={session.user} currentPath="/documents/mine" />
      <section className="workbench document-page" aria-labelledby="document-title">
        <header className="page-header">
          <div>
            <p className="eyebrow">Document Detail</p>
            <h1 id="document-title">{document.title}</h1>
            <p className="intro">发起人：{document.creatorName} · 更新时间：{document.updatedAt}</p>
          </div>
          <div className="page-header-actions">
            {session.user ? (
              <span className="identity-pill">
                当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
              </span>
            ) : null}
            {document.canSubmit ? (
              <form action={submitFromDetailAction}>
                <input type="hidden" name="documentId" value={document.id} />
                <button type="submit" className="inline-action-btn">提交审批</button>
              </form>
            ) : null}
            <Link className="text-action" href="/documents/mine">返回列表</Link>
          </div>
        </header>
        {params?.saved === "1" ? (
          <p className="form-success" role="status">
            草稿已保存。你可以继续在下方上传附件，或直接点击右上角「提交审批」。
          </p>
        ) : null}
        <dl className="document-meta">
          <div>
            <dt>状态</dt>
            <dd>{documentStatusLabels[document.status]}</dd>
          </div>
          <div>
            <dt>紧急程度</dt>
            <dd>{documentUrgencyLabel(document.urgency)}</dd>
          </div>
          <div>
            <dt>当前节点</dt>
            <dd>{document.currentStep}</dd>
          </div>
        </dl>
        <article className="document-body">{document.body}</article>
        <ApprovalPanel document={document} error={params?.error} />
        <AttachmentManager
          documentId={document.id}
          initialAttachments={document.attachments}
          initialError={params?.error}
        />
        <section className="history-list" aria-labelledby="history-title">
          <h2 id="history-title">审批记录</h2>
          {document.history.map((record) => (
            <article key={`${record.actor}-${record.actedAt}`}>
              <strong>{record.actor}</strong>
              <span className={record.action === "rejected" ? "badge badge-danger" : record.action === "approved" ? "badge badge-success" : "badge badge-neutral"}>
                {approvalDecisionLabel(record.action)}
              </span>
              {record.comment ? <p>{record.comment}</p> : null}
              <small>{record.actedAt}</small>
            </article>
          ))}
          {document.history.length === 0 ? <p className="empty-state">暂无审批记录。</p> : null}
        </section>
      </section>
    </main>
  );
}
