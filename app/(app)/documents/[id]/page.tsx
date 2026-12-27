import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApprovalPanel } from "@/components/approval-panel";
import { AttachmentManager } from "@/components/attachment-manager";
import { Sidebar } from "@/components/sidebar";
import { WorkflowTrajectory } from "@/components/workflow-trajectory";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { saveDocumentDraftAction, submitDocumentDraftAction, withdrawSubmittedDocumentAction } from "@/lib/document-actions";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { approvalDecisionLabel, documentUrgencyLabel, getDocumentDetail } from "@/lib/document-queries";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const urgencyOptions = Object.entries(urgencyLabels) as [DocumentUrgency, string][];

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

  const updateDraftFromDetailAction = async (formData: FormData) => {
    "use server";

    const result = await saveDocumentDraftAction(formData);
    if (!result.ok) {
      redirect(`/documents/${id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${id}?saved=updated`);
  };

  const withdrawFromDetailAction = async (formData: FormData) => {
    "use server";

    const result = await withdrawSubmittedDocumentAction(formData);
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
            {document.canWithdraw ? (
              <form action={withdrawFromDetailAction}>
                <input type="hidden" name="documentId" value={document.id} />
                <button type="submit" className="inline-action-btn danger-btn">撤回</button>
              </form>
            ) : null}
            <Link className="text-action" href="/documents/mine">返回列表</Link>
          </div>
        </header>
        {params?.saved === "1" ? (
          <p className="form-success" role="status">
            草稿已保存。你可以继续修改内容、在下方上传附件，或直接点击右上角「提交审批」。
          </p>
        ) : null}
        {params?.saved === "updated" ? (
          <p className="form-success" role="status">
            草稿内容已更新。你可以继续上传附件或点击右上角「提交审批」。
          </p>
        ) : null}
        {params?.error && !document.canApprove ? (
          <p className="form-error" role="alert">
            操作失败：{params.error}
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
        {document.canSubmit ? (
          <section className="list-panel" aria-labelledby="edit-draft-title">
            <h2 id="edit-draft-title">编辑公文内容</h2>
            <form className="document-form" action={updateDraftFromDetailAction}>
              <input type="hidden" name="documentId" value={document.id} />
              <label>
                <span>公文标题</span>
                <input name="title" defaultValue={document.title} required />
              </label>
              <label>
                <span>公文正文</span>
                <textarea name="body" defaultValue={document.body} rows={8} required />
              </label>
              <label>
                <span>紧急程度</span>
                <select name="urgency" defaultValue={document.urgency}>
                  {urgencyOptions.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-actions">
                <button type="submit">保存修改</button>
              </div>
            </form>
          </section>
        ) : (
          <article className="document-body">{document.body}</article>
        )}
        <ApprovalPanel document={document} error={params?.error} />
        <AttachmentManager
          documentId={document.id}
          initialAttachments={document.attachments}
          readOnly={!document.canSubmit}
        />
        <WorkflowTrajectory nodes={document.workflowNodes} />
        <section className="history-list" aria-labelledby="history-title">
          <h2 id="history-title">审批记录</h2>
          {document.history.map((record) => (
            <article key={record.id}>
              <strong>{record.actor}</strong>
              {record.stepName ? <span className="badge badge-neutral">{record.stepName}</span> : null}
              <span className={record.action === "rejected" || record.action === "returned" ? "badge badge-danger" : record.action === "approved" ? "badge badge-success" : "badge badge-neutral"}>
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
