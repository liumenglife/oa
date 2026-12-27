import { notFound, redirect } from "next/navigation";
import { ApprovalPanel } from "@/components/approval-panel";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { createAttachmentDownloadUrlAction, uploadDocumentAttachmentAction } from "@/lib/document-actions";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { documentUrgencyLabel, getDocumentDetail } from "@/lib/document-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type DocumentDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ error?: string }>;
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

  const uploadAttachmentFormAction = async (formData: FormData) => {
    "use server";

    const result = await uploadDocumentAttachmentAction(formData);
    if (!result.ok) {
      redirect(`/documents/${id}?error=${encodeURIComponent(result.error)}`);
    }
  };
  const downloadAttachmentFormAction = async (formData: FormData) => {
    "use server";

    const result = await createAttachmentDownloadUrlAction(formData);
    if (!result.ok) {
      redirect(`/documents/${id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(result.url);
  };

  return (
    <main className="app-shell">
      <Sidebar role={role} />
      <section className="workbench document-page" aria-labelledby="document-title">
        <p className="eyebrow">Document Detail</p>
        <div className="document-heading">
          <div>
            <h1 id="document-title">{document.title}</h1>
            <p className="intro">发起人：{document.creatorName}</p>
          </div>
        </div>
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
        <section className="attachment-placeholder" aria-labelledby="attachment-title">
          <strong id="attachment-title">附件</strong>
          {params?.error ? <p className="form-error">{params.error}</p> : null}
          <form className="attachment-form" action={uploadAttachmentFormAction}>
            <input type="hidden" name="documentId" value={document.id} />
            <label>
              上传附件
              <input name="file" type="file" required />
            </label>
            <button type="submit">上传</button>
          </form>
          <ul className="attachment-list">
            {document.attachments.map((attachment) => (
              <li key={attachment.id}>
                <span>{attachment.fileName}</span>
                <form action={downloadAttachmentFormAction}>
                  <input type="hidden" name="attachmentId" value={attachment.id} />
                  <button type="submit">下载附件</button>
                </form>
              </li>
            ))}
          </ul>
          {document.attachments.length === 0 ? <p>暂无附件。</p> : null}
        </section>
        <section className="history-list" aria-labelledby="history-title">
          <h2 id="history-title">审批记录</h2>
          {document.history.map((record) => (
            <article key={`${record.actor}-${record.actedAt}`}>
              <strong>{record.actor}</strong>
              <span>{record.action}</span>
              <p>{record.comment}</p>
              <small>{record.actedAt}</small>
            </article>
          ))}
          {document.history.length === 0 ? <p className="empty-state">暂无审批记录。</p> : null}
        </section>
      </section>
    </main>
  );
}
