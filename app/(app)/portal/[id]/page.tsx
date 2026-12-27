import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { requireAuthenticatedRole } from "@/lib/document-access";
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

  return (
    <main className="app-shell">
      <Sidebar role={role} user={session.user} currentPath="/home" />
      <section className="workbench document-page" aria-labelledby="portal-article-title">
        <header className="page-header">
          <div>
            <Link className="text-action" href="/home">
              返回门户首页
            </Link>
          </div>
          <div className="page-header-actions">
            {article.canOpenInternalDocument && article.documentId ? (
              <Link className="secondary-btn" href={`/documents/${article.documentId}`}>
                查看内部审批详情
              </Link>
            ) : null}
            {role === "admin" && article.status === "published" ? (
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
          <p className="form-error" role="alert">
            操作失败：{params.error}
          </p>
        ) : null}
        {params?.notice === "unpublished" || article.status === "unpublished" ? (
          <p className="form-error" role="status">
            该条公文已下架，仅管理员可见，不再对普通员工展示。
          </p>
        ) : null}

        <article className={isRedHeader ? "portal-reader is-red-header" : "portal-reader"}>
          {isRedHeader ? (
            <div className="red-header-masthead">
              <div className="red-header-org">企业正式发文</div>
              {article.docNumber ? (
                <div className="red-header-docno">{article.docNumber}</div>
              ) : null}
              <hr className="red-header-divider" />
            </div>
          ) : null}

          <div className="item-meta-row">
            <span className={isRedHeader ? "badge badge-danger" : "badge badge-accent"}>
              {publishCategoryLabels[article.category]}
            </span>
            {article.isPinned ? <span className="badge badge-warning">置顶头条</span> : null}
            {!isRedHeader && article.docNumber ? (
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

          <div className="portal-reader-body">{article.body}</div>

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
                    <div className="attachment-item-actions">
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
      </section>
    </main>
  );
}
