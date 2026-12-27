import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/app/(app)/admin/_lib";
import { PublishScopeFields } from "@/components/publish-scope-fields";
import { WordRichEditor } from "@/components/word-rich-editor";
import { getCurrentSession } from "@/lib/auth";
import { publishCategoryLabels, publishScopeLabels } from "@/lib/bpm/free-flow";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import { listPublishedArticles, resolveRedHeaderDefaults } from "@/lib/portal";
import { quickPublishArticleAction, unpublishArticleAction } from "@/lib/portal-actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

type AdminPublishPageProps = {
  searchParams?: Promise<{ error?: string; notice?: string }>;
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
  const [articles, directory] = await Promise.all([
    listPublishedArticles(supabase, { includeUnpublished: true }),
    loadOrgDirectory(supabase),
  ]);

  const flatOrgNodes = flattenOrgTree(buildOrgTree(directory.departments));
  const orgNameMap = new Map(flatOrgNodes.map((o) => [o.id, o.name]));
  const adminProfile = directory.profiles.find((p) => p.id === session.user?.id);
  const adminDept = directory.departments.find((d) => d.id === adminProfile?.departmentId);
  const redHeaderDefaults = resolveRedHeaderDefaults(directory.departments, adminDept?.name);

  const handleQuickPublish = async (formData: FormData) => {
    "use server";

    const result = await quickPublishArticleAction(formData);
    if (!result.ok) {
      redirect(`/admin/publish?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/publish?notice=published");
  };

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
            OA 管理员可在此直接快速发布集团新闻、红头文件、重要通知或规章制度至门户首页，并管理所有已发布与已下架公文。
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
      {params?.notice === "published" ? (
        <p className="form-success" role="status">
          内容已快速发布至企业门户首页。
        </p>
      ) : null}
      {params?.notice === "unpublished" ? (
        <p className="form-success" role="status">
          已将该条门户内容下架。
        </p>
      ) : null}

      <section className="list-panel" aria-labelledby="quick-publish-title">
        <h2 id="quick-publish-title">快速发布到首页</h2>
        <form className="document-form bpm-inline-form" action={handleQuickPublish}>
          <label>
            <span>发布标题</span>
            <input
              name="title"
              placeholder="例如：关于 2026 年五一劳动节放假及值班安排的通知"
              required
            />
          </label>

          <PublishScopeFields
            defaultCategory="red_header"
            defaultScopeType="all"
            defaultHeaderOrgName={redHeaderDefaults.headerOrgName}
            defaultSignOrgName={redHeaderDefaults.signOrgName}
            defaultIssueDate={redHeaderDefaults.issueDate}
            defaultPrintOrgName={redHeaderDefaults.printOrgName}
            orgOptions={flatOrgNodes.map((o) => ({ id: o.id, pathLabel: o.pathLabel }))}
          />

          <label>
            <span>摘要（选填，留空自动提取正文前 140 字）</span>
            <input name="summary" placeholder="用于首页头条卡片展示的简短摘要" />
          </label>

          <div className="editor-field-block">
            <span className="editor-field-label">正式正文（Word 所见即所得）</span>
            <WordRichEditor
              name="body"
              label="正式正文"
              placeholder="在此撰写面向全集团或指定子公司发布的正式红头文件、通知或新闻正文"
              required
            />
          </div>

          <div className="form-actions">
            <button type="submit">立即发布到门户首页</button>
          </div>
        </form>
      </section>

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
