import Link from "next/link";
import { ApprovalPanel } from "@/components/approval-panel";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { getDemoDocument, urgencyLabels } from "@/lib/documents";

type ApproveDocumentPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ApproveDocumentPage({ params }: ApproveDocumentPageProps) {
  const [{ id }, session] = await Promise.all([params, getCurrentSession()]);
  const role = requireAuthenticatedRole(session);
  const document = getDemoDocument(id);

  return (
    <main className="app-shell">
      <Sidebar role={role} />
      <section className="workbench document-page approval-layout" aria-labelledby="approve-title">
        <div>
          <p className="eyebrow">Review Desk</p>
          <h1 id="approve-title">{document.title}</h1>
          <p className="intro">审批页面使用本地演示数据展示状态流转，不代表真实数据库写入。</p>
          <dl className="document-meta">
            <div>
              <dt>状态</dt>
              <dd>{documentStatusLabels[document.status]}</dd>
            </div>
            <div>
              <dt>紧急程度</dt>
              <dd>{urgencyLabels[document.urgency]}</dd>
            </div>
          </dl>
          <article className="document-body">{document.body}</article>
          <Link className="text-action" href={`/documents/${document.id}`}>
            返回公文详情
          </Link>
        </div>
        <ApprovalPanel document={document} />
      </section>
    </main>
  );
}
