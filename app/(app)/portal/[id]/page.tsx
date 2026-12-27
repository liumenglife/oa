import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintArticleButton } from "@/components/print-article-button";
import { RichTextViewer } from "@/components/rich-text-viewer";
import { SealStampSvg } from "@/components/seal-stamp-svg";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { requireAuthenticatedRole } from "@/lib/document-access";
import { hasPermission } from "@/lib/permissions";
import {
  getPublishedArticleDetail,
  publishCategoryLabels,
  publishScopeLabels,
} from "@/lib/portal";
import { unpublishArticleAction } from "@/lib/portal-actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type PortalArticlePageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ notice?: string; error?: string }>;
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRecipientWithColon(recipientOrg: string) {
  const trimmed = recipientOrg.trim();
  if (!trimmed) return "";
  return /[：:]$/.test(trimmed) ? trimmed : `${trimmed}：`;
}

export default async function PortalArticlePage({
  params: routeParams,
  searchParams,
}: PortalArticlePageProps) {
  const [{ id }, params, session] = await Promise.all([
    routeParams,
    searchParams,
    getCurrentSession(),
  ]);
  const role = requireAuthenticatedRole(session);
  const profileId = session.user?.id;
  if (!profileId) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const article = await getPublishedArticleDetail(supabase, id, profileId);

  if (!article) {
    notFound();
  }

  const handleUnpublish = async (formData: FormData) => {
    "use server";

    const result = await unpublishArticleAction(formData);
    if (!result.ok) {
      redirect(`/portal/${id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/portal/${id}?notice=unpublished`);
  };

  const isRedHeader = article.category === "red_header";
  const formattedRecipient = formatRecipientWithColon(article.recipientOrg);
  const canPublish = hasPermission(session.user, "portal:publish");

  return (
    <main className="app-shell">
      <div className="no-print">
        <Sidebar role={role} user={session.user} currentPath="/home" />
      </div>
      <section className="workbench document-page portal-article-stage" aria-labelledby="portal-article-title">
        <header className="page-header no-print">
          <div>
            <Link className="text-action" href="/home">
              返回门户首页
            </Link>
          </div>
          <div className="page-header-actions">
            <PrintArticleButton />
            {canPublish ? (
              <Link
                className={
                  article.status === "unpublished" ? "inline-action-btn" : "secondary-btn"
                }
                href={`/admin/publish?edit=${article.id}`}
              >
                {article.status === "unpublished" ? "编辑并重新发布" : "编辑修订"}
              </Link>
            ) : null}
            {article.canOpenInternalDocument && article.documentId ? (
              <Link className="secondary-btn" href={`/documents/${article.documentId}`}>
                查看内部审批详情
              </Link>
            ) : null}
            {canPublish && article.status === "published" ? (
              <form action={handleUnpublish}>
                <input type="hidden" name="articleId" value={article.id} />
                {article.documentId ? (
                  <input type="hidden" name="documentId" value={article.documentId} />
                ) : null}
                <button type="submit" className="inline-action-btn danger-btn">
                  下架撤回发布
                </button>
              </form>
            ) : null}
          </div>
        </header>

        {params?.error ? (
          <p className="form-error no-print" role="alert">
            操作失败：{params.error}
          </p>
        ) : null}
        {params?.notice === "unpublished" || article.status === "unpublished" ? (
          <div className="published-banner no-print" role="status">
            <div>
              <strong>该条公文已下架（原文内容与套红要素已完整保留）</strong>
              <span>
                普通员工不再可见。你可以点击右侧「编辑并重新发布」修正错别字或调整范围后重新发布，无需从头重新编辑。
              </span>
            </div>
            {canPublish ? (
              <div className="published-banner-actions">
                <Link className="inline-action-btn" href={`/admin/publish?edit=${article.id}`}>
                  编辑并重新发布
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        {isRedHeader ? (
          <div className="official-paper-wrapper">
            <div className="official-paper-screen-bar no-print">
              <div className="item-meta-row">
                <span className="badge badge-danger">{publishCategoryLabels[article.category]}</span>
                {article.isPinned ? <span className="badge badge-warning">置顶头条</span> : null}
                <span className="badge badge-neutral">
                  {publishScopeLabels[article.scopeType]}
                </span>
              </div>
              <div className="official-paper-screen-stats">
                {article.sealSnapshot ? (
                  <span>已盖章：{article.sealSnapshot.name}</span>
                ) : null}
                <span>发布核准：{article.publishedByName}</span>
                <span>发布时间：{article.publishedAt}</span>
                <span>已阅读：{article.viewCount} 人</span>
              </div>
            </div>

            <article className="official-red-paper" aria-label="国家标准红头文件版式">
              {/* 1. 文头（红头大字） */}
              <header className="official-masthead">
                <div className="official-masthead-title">{article.headerOrgName}</div>
                {/* 2. 上粗下细双红线 */}
                <div className="official-double-rule" aria-hidden="true" />
              </header>

              {/* 3. 发文字号：空一行，3号仿宋，居右空一字 */}
              {article.docNumber ? (
                <div className="official-doc-number">{article.docNumber}</div>
              ) : (
                <div className="official-doc-number is-empty" aria-hidden="true" />
              )}

              {/* 4. 公文标题：空一行，2号小标宋/宋体居中 */}
              <h1 id="portal-article-title" className="official-doc-title">
                {article.title}
              </h1>

              {/* 5. 主送机关（可选）：空一行，顶格 + 全角冒号 */}
              {formattedRecipient ? (
                <p className="official-recipient">{formattedRecipient}</p>
              ) : null}

              {/* 6. 正文：3号仿宋，自然段首行缩进两字，完整呈现 Word 富文本与表格 */}
              <div className="official-doc-body">
                <RichTextViewer content={article.body} variant="official" />
              </div>

              {/* 7. 附件说明：左空二字「附件：」，多附件悬挂对齐 */}
              {article.attachments.length > 0 ? (
                <section className="official-attachments" aria-labelledby="official-att-label">
                  <span id="official-att-label" className="official-attachments-label">
                    附件：
                  </span>
                  <ol className="official-attachments-list">
                    {article.attachments.map((att, idx) => (
                      <li key={att.id}>
                        <span className="official-att-index">
                          {article.attachments.length > 1 ? `${idx + 1}. ` : ""}
                        </span>
                        <a
                          className="official-att-link"
                          href={`/api/portal/attachments/${att.id}`}
                        >
                          {att.fileName}
                        </a>
                        <small className="official-att-size no-print">
                          （{formatFileSize(att.sizeBytes)}，点击下载）
                        </small>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {/* 8. 落款：成文日期居右空四字，发文机关署名以成文日期为准居中编排（如有印章则骑年盖月叠印） */}
              <div className="official-signature-wrap">
                <div className="official-signature-inner">
                  {article.sealSnapshot ? (
                    <div className="official-seal-overlay">
                      <SealStampSvg seal={article.sealSnapshot} size={156} />
                    </div>
                  ) : null}
                  <div className="official-sign-org">{article.signOrgName}</div>
                  <div className="official-sign-date">{article.issueDate}</div>
                </div>
              </div>

              {/* 9. 版记（页脚双横线）与页码 */}
              <footer className="official-colophon">
                <div className="official-colophon-row">
                  <span>{article.printOrgName}</span>
                  <span className="official-colophon-date">{article.issueDate}印发</span>
                </div>
                <div className="official-page-number">— 1 —</div>
              </footer>
            </article>
          </div>
        ) : (
          <article className="portal-reader">
            <div className="item-meta-row">
              <span className="badge badge-accent">
                {publishCategoryLabels[article.category]}
              </span>
              {article.isPinned ? <span className="badge badge-warning">置顶头条</span> : null}
              {article.docNumber ? (
                <span className="badge badge-neutral">{article.docNumber}</span>
              ) : null}
              <span className="badge badge-neutral">
                {publishScopeLabels[article.scopeType]}
              </span>
            </div>

            <h1 id="portal-article-title" className="portal-reader-title">
              {article.title}
            </h1>

            <div className="portal-reader-meta">
              {article.sourceDepartmentName ? (
                <span>发文部门：{article.sourceDepartmentName}</span>
              ) : null}
              <span>发布核准：{article.publishedByName}</span>
              <span>发布时间：{article.publishedAt}</span>
              <span>已阅读：{article.viewCount} 人</span>
            </div>

            {article.coverImageUrl ? (
              <figure className="portal-reader-cover">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={article.coverImageUrl} alt={article.title} />
              </figure>
            ) : null}

            <div className="portal-reader-body">
              <RichTextViewer content={article.body} />
            </div>

            {article.sealSnapshot ? (
              <div className="portal-reader-seal-row">
                <div className="portal-reader-seal-stamp">
                  <SealStampSvg seal={article.sealSnapshot} size={132} />
                </div>
                <div className="portal-reader-seal-caption">
                  <strong>{article.sealSnapshot.name}</strong>
                  <small className="tabular-nums">
                    {article.sealedByName ? `用印人：${article.sealedByName}` : ""}
                    {article.sealedAt ? ` · 用印时间：${article.sealedAt}` : ""}
                  </small>
                </div>
              </div>
            ) : null}

            {article.attachments.length > 0 ? (
              <section className="portal-reader-attachments" aria-labelledby="portal-att-title">
                <h2 id="portal-att-title">正式发文附件（{article.attachments.length}）</h2>
                <ul className="attachment-list">
                  {article.attachments.map((att) => (
                    <li key={att.id}>
                      <div className="attachment-item-info">
                        <div className="attachment-item-meta">
                          <a
                            className="attachment-name-link"
                            href={`/api/portal/attachments/${att.id}`}
                          >
                            {att.fileName}
                          </a>
                          <small>{formatFileSize(att.sizeBytes)}</small>
                        </div>
                      </div>
                      <div className="attachment-item-actions no-print">
                        <a
                          className="attachment-action-link"
                          href={`/api/portal/attachments/${att.id}`}
                        >
                          下载附件
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </article>
        )}
      </section>
    </main>
  );
}
