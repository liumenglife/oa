import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getDemoSession } from "@/lib/auth";
import { getDemoDocument, urgencyLabels } from "@/lib/documents";

type DocumentDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function DocumentDetailPage({ params }: DocumentDetailPageProps) {
  const [{ id }, session] = await Promise.all([params, getDemoSession()]);
  const role = session.user?.role ?? "employee";
  const document = getDemoDocument(id);

  return (
    <main className="app-shell">
      <Sidebar role={role} />
      <section className="workbench document-page" aria-labelledby="document-title">
        <p className="eyebrow">Document Detail</p>
        <div className="document-heading">
          <div>
            <h1 id="document-title">{document.title}</h1>
            <p className="intro">发起人：{document.creator}</p>
          </div>
          <Link className="text-action" href={`/documents/${document.id}/approve`}>
            进入审批
          </Link>
        </div>
        <dl className="document-meta">
          <div>
            <dt>状态</dt>
            <dd>{documentStatusLabels[document.status]}</dd>
          </div>
          <div>
            <dt>紧急程度</dt>
            <dd>{urgencyLabels[document.urgency]}</dd>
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
            {document.attachments.map((attachment) => (
              <li key={attachment}>{attachment}</li>
            ))}
          </ul>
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
        </section>
      </section>
    </main>
  );
}
