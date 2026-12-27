"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { documentStatusLabels } from "@/lib/approval";
import { publishCategoryLabels, type PublishCategory } from "@/lib/bpm/free-flow";
import type { CcDocumentItem } from "@/lib/cc-remind";
import type { ApprovalTaskListItem, DocumentListItem } from "@/lib/document-queries";
import { filterPortalArticlesByCriteria } from "@/lib/list-filters";
import type { PublishedArticleSummary } from "@/lib/portal";

type ArticleTab = "all" | PublishCategory;
type OfficeTab = "todo" | "cc" | "done" | "mine" | "drafts";

type PortalHomeBoardProps = {
  isAdmin: boolean;
  articles: PublishedArticleSummary[];
  todoTasks: ApprovalTaskListItem[];
  ccDocuments: CcDocumentItem[];
  doneTasks: ApprovalTaskListItem[];
  myDocuments: DocumentListItem[];
  draftDocuments: DocumentListItem[];
};

const ARTICLE_TABS: Array<{ key: ArticleTab; label: string }> = [
  { key: "all", label: "最新信息" },
  { key: "red_header", label: publishCategoryLabels.red_header },
  { key: "notice", label: publishCategoryLabels.notice },
  { key: "news", label: publishCategoryLabels.news },
  { key: "policy", label: publishCategoryLabels.policy },
];

export function PortalHomeBoard({
  isAdmin,
  articles,
  todoTasks,
  ccDocuments,
  doneTasks,
  myDocuments,
  draftDocuments,
}: PortalHomeBoardProps) {
  const [articleTab, setArticleTab] = useState<ArticleTab>("all");
  const [articleKeyword, setArticleKeyword] = useState("");
  const [officeTab, setOfficeTab] = useState<OfficeTab>("todo");

  const unreadCcCount = useMemo(
    () => ccDocuments.filter((item) => !item.read).length,
    [ccDocuments],
  );

  const filteredArticles = useMemo(
    () =>
      filterPortalArticlesByCriteria(articles, {
        category: articleTab,
        keyword: articleKeyword,
      }),
    [articleTab, articleKeyword, articles],
  );

  const featuredArticle = filteredArticles[0] ?? null;
  const listArticles = filteredArticles.slice(1, 9);

  const officeTabs: Array<{ key: OfficeTab; label: string; count: number; moreHref: string }> = [
    { key: "todo", label: "我的待办", count: todoTasks.length, moreHref: "/tasks/todo" },
    { key: "cc", label: "抄送待阅", count: unreadCcCount || ccDocuments.length, moreHref: "/documents/cc" },
    { key: "done", label: "我的已办", count: doneTasks.length, moreHref: "/tasks/done" },
    { key: "mine", label: "我发起的", count: myDocuments.length, moreHref: "/documents/mine" },
    { key: "drafts", label: "我的草稿", count: draftDocuments.length, moreHref: "/documents/drafts" },
  ];

  const activeOfficeTabMeta = officeTabs.find((t) => t.key === officeTab) ?? officeTabs[0];

  return (
    <div className="portal-home-stack">
      {/* 上半区：集团与子公司信息发布（红头文件 / 重要通知 / 集团新闻 / 规章制度） */}
      <section className="portal-card" aria-labelledby="portal-info-title">
        <div className="portal-card-header">
          <div className="portal-tab-strip" role="tablist" aria-label="信息发布栏目">
            <h2 id="portal-info-title" className="sr-only">
              集团与子公司信息发布
            </h2>
            {ARTICLE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={articleTab === tab.key}
                className={
                  articleTab === tab.key ? "portal-tab-btn is-active" : "portal-tab-btn"
                }
                onClick={() => setArticleTab(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="portal-card-actions">
            <div className="portal-search-box">
              <input
                type="search"
                value={articleKeyword}
                onChange={(e) => setArticleKeyword(e.target.value)}
                placeholder="检索标题、文号或部门"
                aria-label="检索门户发文"
              />
              {articleKeyword ? (
                <button
                  type="button"
                  className="portal-search-clear"
                  onClick={() => setArticleKeyword("")}
                >
                  清除
                </button>
              ) : null}
            </div>
            {isAdmin ? (
              <Link className="text-action" href="/admin/publish">
                + 快速发布
              </Link>
            ) : null}
          </div>
        </div>

        {filteredArticles.length === 0 ? (
          <div className="portal-empty-box">
            <p className="empty-state">
              {articleKeyword
                ? `未找到包含「${articleKeyword}」的门户发文，请尝试更换关键词。`
                : "当前栏目暂无面向您所在组织发布的正式发文或通知。"}
            </p>
            {articleKeyword ? (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setArticleKeyword("")}
              >
                清空检索词
              </button>
            ) : isAdmin ? (
              <Link className="inline-action-btn" href="/admin/publish">
                立即发布首条门户信息
              </Link>
            ) : null}
          </div>
        ) : (
          <div className="portal-news-grid">
            {/* 左侧头条精选卡 */}
            {featuredArticle ? (
              <Link
                href={`/portal/${featuredArticle.id}`}
                className={
                  featuredArticle.category === "red_header"
                    ? "portal-featured-card is-red-header"
                    : "portal-featured-card"
                }
              >
                {featuredArticle.coverImageUrl ? (
                  <div className="portal-featured-cover">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={featuredArticle.coverImageUrl} alt={featuredArticle.title} />
                  </div>
                ) : (
                  <div className="portal-featured-banner">
                    <span className="portal-featured-banner-tag">
                      {featuredArticle.category === "red_header" && featuredArticle.headerOrgName
                        ? featuredArticle.headerOrgName
                        : publishCategoryLabels[featuredArticle.category]}
                    </span>
                    {featuredArticle.docNumber ? (
                      <small>{featuredArticle.docNumber}</small>
                    ) : null}
                  </div>
                )}

                <div className="portal-featured-body">
                  {(() => {
                    const showCategoryBadge =
                      Boolean(featuredArticle.coverImageUrl) ||
                      (featuredArticle.category === "red_header" &&
                        Boolean(featuredArticle.headerOrgName) &&
                        featuredArticle.headerOrgName !== publishCategoryLabels.red_header);
                    if (!featuredArticle.isPinned && !showCategoryBadge) {
                      return null;
                    }
                    return (
                      <div className="item-meta-row">
                        {featuredArticle.isPinned ? (
                          <span className="badge badge-danger">头条</span>
                        ) : null}
                        {showCategoryBadge ? (
                          <span
                            className={
                              featuredArticle.category === "red_header"
                                ? "badge badge-danger"
                                : "badge badge-accent"
                            }
                          >
                            {publishCategoryLabels[featuredArticle.category]}
                          </span>
                        ) : null}
                      </div>
                    );
                  })()}
                  <h3>{featuredArticle.title}</h3>
                  {featuredArticle.summary ? <p>{featuredArticle.summary}</p> : null}
                  <div className="portal-featured-foot">
                    <span>{featuredArticle.sourceDepartmentName || featuredArticle.publishedByName}</span>
                    <span>{featuredArticle.publishedAt.slice(0, 10)}</span>
                  </div>
                </div>
              </Link>
            ) : null}

            {/* 右侧编号信息列表 */}
            <ol className="portal-news-list">
              {listArticles.length === 0 ? (
                <li className="portal-news-list-empty">
                  <span className="empty-state">更多已发布发文将按发布时间在此展示。</span>
                </li>
              ) : (
                listArticles.map((article, idx) => (
                  <li key={article.id} className="portal-news-row">
                    <span
                      className={
                        idx < 3 ? "portal-rank-dot is-top" : "portal-rank-dot"
                      }
                    >
                      {idx + 1}
                    </span>
                    <span
                      className={
                        article.category === "red_header"
                          ? "badge badge-danger"
                          : "badge badge-neutral"
                      }
                    >
                      {publishCategoryLabels[article.category]}
                    </span>
                    <Link className="portal-news-link" href={`/portal/${article.id}`}>
                      {article.title}
                    </Link>
                    <small className="portal-news-date">
                      {article.publishedAt.slice(0, 10)}
                    </small>
                  </li>
                ))
              )}
            </ol>
          </div>
        )}
      </section>

      {/* 下半区：个人办公快捷聚合（待办 / 抄送待阅 / 已办 / 我发起的 / 草稿） */}
      <section className="portal-card" aria-labelledby="portal-office-title">
        <div className="portal-card-header">
          <div className="portal-tab-strip" role="tablist" aria-label="个人办公事项切换">
            <h2 id="portal-office-title" className="sr-only">
              个人办公快捷中心
            </h2>
            {officeTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={officeTab === tab.key}
                className={
                  officeTab === tab.key ? "portal-tab-btn is-active" : "portal-tab-btn"
                }
                onClick={() => setOfficeTab(tab.key)}
              >
                {tab.label}
                <span className="portal-tab-count">({tab.count})</span>
              </button>
            ))}
          </div>

          <div className="portal-card-actions">
            <Link className="text-action" href={activeOfficeTabMeta.moreHref}>
              查看全部
            </Link>
            <Link className="text-action" href="/documents/new">
              + 新建流程
            </Link>
          </div>
        </div>

        <ol className="portal-office-list">
          {officeTab === "todo" ? (
            todoTasks.length === 0 ? (
              <li className="portal-office-empty">当前暂无待处理的审批事项。</li>
            ) : (
              todoTasks.slice(0, 8).map((task, idx) => (
                <li key={task.id} className="portal-office-row">
                  <span className={idx < 3 ? "portal-rank-dot is-top" : "portal-rank-dot"}>
                    {idx + 1}
                  </span>
                  <Link className="portal-office-title" href={`/documents/${task.documentId}`}>
                    {task.title}
                  </Link>
                  <span className="portal-office-col">{task.creatorName}</span>
                  <span className="badge badge-accent">{task.currentStep}</span>
                  <small className="portal-office-date">{task.handledAt.slice(0, 10)}</small>
                </li>
              ))
            )
          ) : null}

          {officeTab === "cc" ? (
            ccDocuments.length === 0 ? (
              <li className="portal-office-empty">当前暂无抄送给您的公文。</li>
            ) : (
              ccDocuments.slice(0, 8).map((doc, idx) => (
                <li key={doc.id} className="portal-office-row">
                  <span className={idx < 3 ? "portal-rank-dot is-top" : "portal-rank-dot"}>
                    {idx + 1}
                  </span>
                  <Link className="portal-office-title" href={`/documents/${doc.documentId}`}>
                    {doc.title}
                  </Link>
                  <span className="portal-office-col">{doc.creatorName}</span>
                  <span className={doc.read ? "badge badge-neutral" : "badge badge-warning"}>
                    {doc.read ? "已阅" : "未阅"}
                  </span>
                  <small className="portal-office-date">{doc.createdAt.slice(0, 10)}</small>
                </li>
              ))
            )
          ) : null}

          {officeTab === "done" ? (
            doneTasks.length === 0 ? (
              <li className="portal-office-empty">当前暂无已办记录。</li>
            ) : (
              doneTasks.slice(0, 8).map((task, idx) => (
                <li key={task.id} className="portal-office-row">
                  <span className="portal-rank-dot">{idx + 1}</span>
                  <Link className="portal-office-title" href={`/documents/${task.documentId}`}>
                    {task.title}
                  </Link>
                  <span className="portal-office-col">{task.creatorName}</span>
                  <span className="badge badge-neutral">{documentStatusLabels[task.status]}</span>
                  <small className="portal-office-date">{task.handledAt.slice(0, 10)}</small>
                </li>
              ))
            )
          ) : null}

          {officeTab === "mine" ? (
            myDocuments.length === 0 ? (
              <li className="portal-office-empty">您尚未发起任何公文或业务流程。</li>
            ) : (
              myDocuments.slice(0, 8).map((doc, idx) => (
                <li key={doc.id} className="portal-office-row">
                  <span className="portal-rank-dot">{idx + 1}</span>
                  <Link className="portal-office-title" href={`/documents/${doc.id}`}>
                    {doc.title}
                  </Link>
                  <span className="portal-office-col">{doc.currentStep}</span>
                  <span className={doc.status === "approved" ? "badge badge-success" : "badge badge-accent"}>
                    {documentStatusLabels[doc.status]}
                  </span>
                  <small className="portal-office-date">{doc.updatedAt.slice(0, 10)}</small>
                </li>
              ))
            )
          ) : null}

          {officeTab === "drafts" ? (
            draftDocuments.length === 0 ? (
              <li className="portal-office-empty">当前草稿箱为空。</li>
            ) : (
              draftDocuments.slice(0, 8).map((doc, idx) => (
                <li key={doc.id} className="portal-office-row">
                  <span className="portal-rank-dot">{idx + 1}</span>
                  <Link className="portal-office-title" href={`/documents/${doc.id}`}>
                    {doc.title}
                  </Link>
                  <span className="portal-office-col">{doc.creatorName}</span>
                  <span className="badge badge-neutral">{documentStatusLabels[doc.status]}</span>
                  <small className="portal-office-date">{doc.updatedAt.slice(0, 10)}</small>
                </li>
              ))
            )
          ) : null}
        </ol>
      </section>
    </div>
  );
}
