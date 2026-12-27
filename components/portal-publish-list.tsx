"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  publishCategoryLabels,
  publishScopeLabels,
  type PublishCategory,
} from "@/lib/bpm/free-flow";
import { filterPortalArticlesByCriteria } from "@/lib/list-filters";
import type { PublishedArticleStatus, PublishedArticleSummary } from "@/lib/portal";

type PortalPublishListProps = {
  articles: PublishedArticleSummary[];
  orgNameMap: Record<string, string>;
  unpublishAction: (formData: FormData) => Promise<void>;
};

export function PortalPublishList({
  articles,
  orgNameMap,
  unpublishAction,
}: PortalPublishListProps) {
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState<PublishCategory | "all">("all");
  const [status, setStatus] = useState<PublishedArticleStatus | "all">("all");

  const filtered = useMemo(
    () => filterPortalArticlesByCriteria(articles, { keyword, category, status }),
    [articles, keyword, category, status],
  );
  const hasFilter = Boolean(keyword || category !== "all" || status !== "all");

  return (
    <section className="list-panel" aria-labelledby="published-list-title">
      <div className="filter-panel-head">
        <h2 id="published-list-title">
          已发布与历史内容管理（
          <span className="tabular-nums">
            {filtered.length}/{articles.length}
          </span>
          ）
        </h2>
      </div>

      <div className="filter-bar-grid portal-publish-filter">
        <label className="filter-field filter-field-wide">
          <span>关键词</span>
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索标题、发文字号、文头机关或发布人"
          />
        </label>
        <label className="filter-field">
          <span>发布栏目</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as PublishCategory | "all")}
          >
            <option value="all">全部栏目</option>
            <option value="red_header">{publishCategoryLabels.red_header}</option>
            <option value="notice">{publishCategoryLabels.notice}</option>
            <option value="news">{publishCategoryLabels.news}</option>
            <option value="policy">{publishCategoryLabels.policy}</option>
          </select>
        </label>
        <label className="filter-field">
          <span>展示状态</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as PublishedArticleStatus | "all")}
          >
            <option value="all">全部状态</option>
            <option value="published">展示中</option>
            <option value="unpublished">已下架</option>
          </select>
        </label>
        {hasFilter ? (
          <div className="filter-actions-row">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setKeyword("");
                setCategory("all");
                setStatus("all");
              }}
            >
              重置筛选
            </button>
          </div>
        ) : null}
      </div>

      <ul className="item-list">
        {filtered.map((article) => {
          const scopeSummary =
            article.scopeType === "all"
              ? publishScopeLabels.all
              : `指定组织：${article.scopeDepartmentIds
                  .map((id) => orgNameMap[id] ?? "组织")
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
                    {article.isPinned ? <span className="badge badge-warning">置顶头条</span> : null}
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
                  <small className="tabular-nums">
                    发布人：{article.publishedByName} · 发布时间：{article.publishedAt} · 阅读：
                    {article.viewCount} 人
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
                    <form action={unpublishAction}>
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
      ) : filtered.length === 0 ? (
        <p className="empty-state">当前筛选条件下暂无匹配的门户发布内容。</p>
      ) : null}
    </section>
  );
}
