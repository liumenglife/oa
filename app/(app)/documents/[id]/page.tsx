import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApprovalPanel } from "@/components/approval-panel";
import { AttachmentManager } from "@/components/attachment-manager";
import { BpmReadonlyGraph } from "@/components/bpm-readonly-graph";
import { DocumentCcPanel } from "@/components/document-cc-panel";
import { DocumentSealPanel } from "@/components/document-seal-panel";
import { DraftEditForm } from "@/components/draft-edit-form";
import { RemindButton } from "@/components/remind-button";
import { RichTextViewer } from "@/components/rich-text-viewer";
import { Sidebar } from "@/components/sidebar";
import { WorkflowTrajectory } from "@/components/workflow-trajectory";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { extractFreeFlowFromGraph, publishCategoryLabels, publishScopeLabels } from "@/lib/bpm/free-flow";
import { saveDocumentDraftAction, submitDocumentDraftAction, withdrawSubmittedDocumentAction } from "@/lib/document-actions";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { approvalDecisionLabel, documentUrgencyLabel, getDocumentDetail } from "@/lib/document-queries";
import { hasPermission, roleLabels } from "@/lib/permissions";
import { getPublishedArticleByDocumentId } from "@/lib/portal";
import { unpublishArticleAction } from "@/lib/portal-actions";
import { canSubjectUseSeal, listOrgSeals, listSealUsages } from "@/lib/seals";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

type DocumentDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ error?: string; saved?: string; ccNotice?: string; ccError?: string; published?: string }>;
};

export default async function DocumentDetailPage({ params: routeParams, searchParams }: DocumentDetailPageProps) {
  const [{ id }, session] = await Promise.all([routeParams, getCurrentSession()]);
  const params = await searchParams;
  const role = requireAuthenticatedRole(session);
  const profileId = session.user?.id;
  if (!profileId) {
    notFound();
  }
  const supabase = await createSupabaseServerClient();
  const [document, publishedArticle, sealUsages, activeSeals] = await Promise.all([
    getDocumentDetail(supabase, id, profileId),
    getPublishedArticleByDocumentId(supabase, id),
    listSealUsages(supabase, { documentId: id }).catch(() => []),
    listOrgSeals(supabase, { onlyActive: true }).catch(() => []),
  ]);

  if (!document) {
    notFound();
  }

  const availableSeals = activeSeals.filter((seal) =>
    canSubjectUseSeal(seal, session.user!),
  );
  const canApplySeal =
    availableSeals.length > 0 &&
    document.status !== "draft" &&
    document.status !== "withdrawn" &&
    document.status !== "rejected";
  const isSealManager = hasPermission(session.user, "admin:manage_seals");

  const unpublishFromDetailAction = async (formData: FormData) => {
    "use server";

    const result = await unpublishArticleAction(formData);
    if (!result.ok) {
      redirect(`/documents/${id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${id}?published=unpublished`);
  };

  const isFreeFlowDraft = document.canSubmit && document.templateFlowMode === "free_flow";
  const orgDirectoryForDraft = isFreeFlowDraft
    ? await loadOrgDirectory(supabase).catch(() => ({
        departments: [],
        positions: [],
        profiles: [],
        roles: [],
      }))
    : null;
  const initialFreeFlowPlan = isFreeFlowDraft
    ? extractFreeFlowFromGraph(document.workflowGraph, document.publishConfig)
    : null;

  const submitFromDetailAction = async (formData: FormData) => {
    "use server";

    const result = await submitDocumentDraftAction(formData);
    if (!result.ok) {
      redirect(`/documents/${id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${id}`);
  };

  // 保留服务端 saveDocumentDraftAction 兜底能力
  void saveDocumentDraftAction;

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
            {document.canRemind || (role === "admin" && (document.status === "in_department_review" || document.status === "in_final_review" || document.status === "in_review")) ? (
              <RemindButton documentId={document.id} />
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
        {params?.published === "1" ? (
          <p className="form-success" role="status">
            公文已确认发布至企业门户首页并完成终审归档。
          </p>
        ) : null}
        {params?.published === "unpublished" ? (
          <p className="form-success" role="status">
            该公文已从企业门户首页下架。
          </p>
        ) : null}
        {publishedArticle && publishedArticle.status === "published" ? (
          <div className="published-banner" role="status">
            <div>
              <strong>已发布至企业门户首页</strong>
              <span>
                栏目：{publishCategoryLabels[publishedArticle.category]}
                {publishedArticle.docNumber ? ` · 文号：${publishedArticle.docNumber}` : ""}
                {" · "}阅读：{publishedArticle.viewCount} 人
              </span>
            </div>
            <div className="published-banner-actions">
              <Link className="inline-action-btn" href={`/portal/${publishedArticle.id}`}>
                查看正式发文页
              </Link>
              {role === "admin" ? (
                <>
                  <Link className="secondary-btn" href={`/admin/publish?edit=${publishedArticle.id}`}>
                    编辑修订
                  </Link>
                  <form action={unpublishFromDetailAction}>
                    <input type="hidden" name="articleId" value={publishedArticle.id} />
                    <input type="hidden" name="documentId" value={document.id} />
                    <button type="submit" className="secondary-btn">
                      下架撤回发布
                    </button>
                  </form>
                </>
              ) : null}
            </div>
          </div>
        ) : publishedArticle && publishedArticle.status === "unpublished" && role === "admin" ? (
          <div className="portal-editing-banner" role="status">
            <span>
              该公文已从企业门户下架，原文与套红要素已完整保留，可修订后一键重新发布。
            </span>
            <Link className="inline-action-btn" href={`/admin/publish?edit=${publishedArticle.id}`}>
              编辑并重新发布
            </Link>
          </div>
        ) : null}
        {params?.error && !document.canApprove ? (
          <p className="form-error" role="alert">
            操作失败：{params.error}
          </p>
        ) : null}
        <dl className="document-meta">
          {document.templateName ? (
            <div>
              <dt>业务流程</dt>
              <dd>{document.templateName}</dd>
            </div>
          ) : null}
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
          {document.publishConfig?.shouldPublish ? (
            <div>
              <dt>门户发布设置</dt>
              <dd>
                {publishCategoryLabels[document.publishConfig.category]} ·{" "}
                {publishScopeLabels[document.publishConfig.scopeType]}
              </dd>
            </div>
          ) : null}
        </dl>
        {document.canSubmit ? (
          <section className="list-panel" aria-labelledby="edit-draft-title">
            <h2 id="edit-draft-title">编辑公文内容</h2>
            <DraftEditForm
              documentId={document.id}
              templateKey={document.templateKey}
              templateName={document.templateName}
              templateFields={document.templateFields}
              initialTitle={document.title}
              initialBody={document.body}
              initialUrgency={document.urgency}
              initialFormData={document.formData}
              isFreeFlowDraft={isFreeFlowDraft}
              initialFreeFlowPlan={initialFreeFlowPlan}
              orgDirectory={orgDirectoryForDraft}
              creatorId={profileId}
            />
          </section>
        ) : (
          <>
            {document.formData && Object.keys(document.formData).length > 0 ? (
              <section className="list-panel" aria-labelledby="business-form-data-title">
                <h2 id="business-form-data-title">{document.templateName ?? "业务表单"}明细</h2>
                <dl className="document-meta business-form-dl">
                  {(document.templateFields ?? Object.keys(document.formData).map((k) => ({ key: k, label: k, type: "text" as const }))).map((field) => {
                    const value = document.formData?.[field.key];
                    if (value === undefined || value === null || value === "") {
                      return null;
                    }
                    return (
                      <div key={field.key}>
                        <dt>{field.label}</dt>
                        <dd>{String(value)}</dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            ) : null}
            <article className="document-body">
              <RichTextViewer content={document.body} />
            </article>
          </>
        )}
        <ApprovalPanel document={document} error={params?.error} />
        <DocumentSealPanel
          documentId={document.id}
          canApply={canApplySeal}
          currentProfileId={profileId}
          isSealManager={isSealManager}
          availableSeals={availableSeals}
          usages={sealUsages}
        />
        <AttachmentManager
          documentId={document.id}
          initialAttachments={document.attachments}
          readOnly={!document.canSubmit}
        />
        <DocumentCcPanel
          document={document}
          currentProfileId={profileId}
          isAdmin={role === "admin"}
          ccNotice={params?.ccNotice}
          ccError={params?.ccError}
        />
        <BpmReadonlyGraph graph={document.workflowGraph} nodeRuns={document.workflowNodes} />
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
