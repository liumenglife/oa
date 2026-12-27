import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { PortalPublishEditor } from "@/components/portal-publish-editor";
import { getCurrentSession } from "@/lib/auth";
import { publishCategoryLabels, publishScopeLabels } from "@/lib/bpm/free-flow";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import {
  getPublishedArticleDetail,
  listPublishedArticles,
  resolveRedHeaderDefaults,
} from "@/lib/portal";
import { unpublishArticleAction } from "@/lib/portal-actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

type AdminPublishPageProps = {
  searchParams?: Promise<{ error?: string; notice?: string; edit?: string }>;
};

export default async function AdminPublishPage({ searchParams }: AdminPublishPageProps) {
  const [session, params] = await Promise.all([getCurrentSession(), searchParams]);
  if (!session.user) {
    redirect("/login");
  }
  if (session.user.role !== "admin") {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const editArticleId = params?.edit?.trim() || "";
  const [articles, directory, editingArticle] = await Promise.all([
    listPublishedArticles(supabase, { includeUnpublished: true }),
    loadOrgDirectory(supabase),
    editArticleId
      ? getPublishedArticleDetail(supabase, editArticleId).catch(() => null)
      : Promise.resolve(null),
  ]);

  const flatOrgNodes = flattenOrgTree(buildOrgTree(directory.departments));
  const orgNameMap = new Map(flatOrgNodes.map((o) => [o.id, o.name]));
  const adminProfile = directory.profiles.find((p) => p.id === session.user?.id);
  const adminDept = directory.departments.find((d) => d.id === adminProfile?.departmentId);
  const redHeaderDefaults = resolveRedHeaderDefaults(directory.departments, adminDept?.name);

  const handleUnpublish = async (formData: FormData) => {
    "use server";

    const result = await unpublishArticleAction(formData);
    if (!result.ok) {
      redirect(`/admin/publish?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/publish?notice=unpublished");
  };

  return (
    <AdminShell user={session.user} currentPath="/admin/publish">
      <header className="page-header">
        <div>
          <h1>企业门户信息发布</h1>
          <p className="intro">
            OA 管理员可在此以 Word 所见即所得方式发布红头文件、重要通知、集团新闻与规章制度，并随时修订或重新发布已下架公文。
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="text-action" href="/home">
            查看门户首页
          </Link>
        </div>
      </header>

      {params?.error ? (
        <p className="form-error" role="alert">
          操作失败：{params.error}
        </p>
      ) : null}
      {params?.notice === "unpublished" ? (
        <p className="form-success" role="status">
          已将该条门户内容下架（正文与套红要素已完整保留，可点击下方列表中的「编辑并重新发布」修订后再次上架）。
        </p>
      ) : null}

      <PortalPublishEditor
        key={editingArticle?.id ?? "new-publish"}
        orgOptions={flatOrgNodes.map((o) => ({ id: o.id, pathLabel: o.pathLabel }))}
        redHeaderDefaults={redHeaderDefaults}
        editingArticle={editingArticle}
      />

      <section className="list-panel" aria-labelledby="published-list-title">
        <h2 id="published-list-title">已发布与历史内容管理（{articles.length}）</h2>
        <ul className="item-list">
          {articles.map((article) => {
            const scopeSummary =
              article.scopeType === "all"
                ? publishScopeLabels.all
                : `指定组织：${article.scopeDepartmentIds
                    .map((id) => orgNameMap.get(id) ?? "组织")
                    .join("、")}`;

            return (
              <li key={article.id}>
                <div className="workflow-list-row">
                  <div className="workflow-list-info">
                    <strong>
                      <Link className="item-title-link" href={`/portal/${article.id}`}>
                        {article.title}
                      </Link>
                    </strong>
                    <div className="item-meta-row">
                      <span
                        className={
                          article.category === "red_header"
                            ? "badge badge-danger"
                            : "badge badge-accent"
                        }
                      >
                        {publishCategoryLabels[article.category]}
                      </span>
                      {article.isPinned ? (
                        <span className="badge badge-warning">置顶头条</span>
                      ) : null}
                      {article.docNumber ? (
                        <span className="badge badge-neutral">{article.docNumber}</span>
                      ) : null}
                      <span className="badge badge-neutral">{scopeSummary}</span>
                      <span
                        className={
                          article.status === "published"
                            ? "badge badge-success"
                            : "badge badge-neutral"
                        }
                      >
                        {article.status === "published" ? "展示中" : "已下架"}
                      </span>
                    </div>
                    <small>
                      发布人：{article.publishedByName} · 发布时间：{article.publishedAt} · 阅读：{article.viewCount} 人
                    </small>
                  </div>

                  <div className="workflow-list-actions">
                    <Link className="text-action" href={`/portal/${article.id}`}>
                      阅读页
                    </Link>
                    <Link
                      className={
                        article.status === "unpublished" ? "inline-action-btn" : "secondary-btn"
                      }
                      href={`/admin/publish?edit=${article.id}`}
                    >
                      {article.status === "unpublished" ? "编辑并重新发布" : "编辑修订"}
                    </Link>
                    {article.documentId ? (
                      <Link className="text-action" href={`/documents/${article.documentId}`}>
                        源审批单
                      </Link>
                    ) : null}
                    {article.status === "published" ? (
                      <form action={handleUnpublish}>
                        <input type="hidden" name="articleId" value={article.id} />
                        {article.documentId ? (
                          <input type="hidden" name="documentId" value={article.documentId} />
                        ) : null}
                        <button type="submit" className="secondary-btn">
                          下架
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {articles.length === 0 ? (
          <p className="empty-state">暂无门户发布记录。</p>
        ) : null}
      </section>
    </AdminShell>
  );
}
