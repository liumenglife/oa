import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApprovalPanel } from "@/components/approval-panel";
import { AttachmentManager } from "@/components/attachment-manager";
import { BpmReadonlyGraph } from "@/components/bpm-readonly-graph";
import { DocumentCcPanel } from "@/components/document-cc-panel";
import { FreeFlowDraftField } from "@/components/free-flow-draft-field";
import { RemindButton } from "@/components/remind-button";
import { RichTextViewer } from "@/components/rich-text-viewer";
import { Sidebar } from "@/components/sidebar";
import { WordRichEditor } from "@/components/word-rich-editor";
import { WorkflowTrajectory } from "@/components/workflow-trajectory";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import { extractFreeFlowFromGraph, publishCategoryLabels, publishScopeLabels } from "@/lib/bpm/free-flow";
import { saveDocumentDraftAction, submitDocumentDraftAction, withdrawSubmittedDocumentAction } from "@/lib/document-actions";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { approvalDecisionLabel, documentUrgencyLabel, getDocumentDetail } from "@/lib/document-queries";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import { roleLabels } from "@/lib/permissions";
import { getPublishedArticleByDocumentId } from "@/lib/portal";
import { unpublishArticleAction } from "@/lib/portal-actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

const urgencyOptions = Object.entries(urgencyLabels) as [DocumentUrgency, string][];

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
  const [document, publishedArticle] = await Promise.all([
    getDocumentDetail(supabase, id, profileId),
    getPublishedArticleByDocumentId(supabase, id),
  ]);

  if (!document) {
    notFound();
  }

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

  const updateDraftFromDetailAction = async (formData: FormData) => {
    "use server";

    if (document.templateFields && document.templateFields.length > 0) {
      const nextFormData: Record<string, unknown> = {};
      for (const field of document.templateFields) {
        const raw = formData.get(`field_${field.key}`);
        if (typeof raw === "string" && raw.trim() !== "") {
          if (field.type === "number") {
            const parsed = Number(raw);
            nextFormData[field.key] = Number.isFinite(parsed) ? parsed : raw.trim();
          } else {
            nextFormData[field.key] = raw.trim();
          }
        }
      }
      formData.set("formDataJson", JSON.stringify(nextFormData));
    }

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
                <form action={unpublishFromDetailAction}>
                  <input type="hidden" name="articleId" value={publishedArticle.id} />
                  <input type="hidden" name="documentId" value={document.id} />
                  <button type="submit" className="secondary-btn">
                    下架撤回发布
                  </button>
                </form>
              ) : null}
            </div>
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
            <form className="document-form" action={updateDraftFromDetailAction}>
              <input type="hidden" name="documentId" value={document.id} />
              {document.templateKey ? (
                <input type="hidden" name="templateKey" value={document.templateKey} />
              ) : null}
              <label>
                <span>公文标题</span>
                <input name="title" defaultValue={document.title} required />
              </label>
              {document.templateFields && document.templateFields.length > 0 ? (
                <div className="composer-dynamic-fields">
                  <h3>{document.templateName ?? "业务表单"} · 业务字段</h3>
                  <div className="composer-field-grid">
                    {document.templateFields.map((field) => {
                      const rawValue = document.formData?.[field.key];
                      const defaultVal =
                        rawValue !== undefined && rawValue !== null ? String(rawValue) : "";
                      return (
                        <label
                          key={field.key}
                          className={field.type === "textarea" ? "composer-field-full" : undefined}
                        >
                          <span>
                            {field.label}
                            {field.required ? " *" : ""}
                          </span>
                          {field.type === "select" ? (
                            <select
                              name={`field_${field.key}`}
                              defaultValue={defaultVal}
                              required={field.required}
                            >
                              <option value="">请选择</option>
                              {(field.options ?? []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : field.type === "textarea" ? (
                            <textarea
                              name={`field_${field.key}`}
                              defaultValue={defaultVal}
                              rows={3}
                              required={field.required}
                            />
                          ) : (
                            <input
                              name={`field_${field.key}`}
                              type={
                                field.type === "number"
                                  ? "number"
                                  : field.type === "date"
                                    ? "date"
                                    : "text"
                              }
                              step={field.type === "number" ? "any" : undefined}
                              defaultValue={defaultVal}
                              placeholder={field.placeholder}
                              required={field.required}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <div className="editor-field-block">
                <span className="editor-field-label">公文正文（Word 所见即所得）</span>
                <WordRichEditor name="body" defaultValue={document.body} label="公文正文" required />
              </div>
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
              {isFreeFlowDraft && orgDirectoryForDraft && initialFreeFlowPlan ? (
                <FreeFlowDraftField
                  initialPlan={initialFreeFlowPlan}
                  directory={orgDirectoryForDraft}
                  creatorId={profileId}
                />
              ) : null}
              <div className="form-actions">
                <button type="submit">保存修改</button>
              </div>
            </form>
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
