import { notFound } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { documentUrgencyLabel, getDocumentDetail } from "@/lib/document-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type DocumentDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function DocumentDetailPage({ params }: DocumentDetailPageProps) {
  const [{ id }, session] = await Promise.all([params, getCurrentSession()]);
  const role = requireAuthenticatedRole(session);
  const document = await getDocumentDetail(await createSupabaseServerClient(), id);

  if (!document) {
    notFound();
  }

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
        <section className="attachment-placeholder" aria-labelledby="attachment-title">
          <strong id="attachment-title">附件</strong>
          <ul>
            {document.attachments.map((attachment) => <li key={attachment}>{attachment}</li>)}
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
