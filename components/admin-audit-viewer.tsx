"use client";

import Link from "next/link";
import { useState } from "react";
import {
  auditActionMeta,
  auditCategoryLabels,
  type AuditActorOption,
  type AuditCategory,
  type AuditLogItem,
} from "@/lib/audit-queries";

type AdminAuditViewerProps = {
  items: AuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  actors: AuditActorOption[];
  filters: {
    keyword: string;
    category: AuditCategory;
    action: string;
    actorId: string;
    dateFrom: string;
    dateTo: string;
  };
};

const categoryOrder: AuditCategory[] = [
  "all",
  "auth",
  "document",
  "approval",
  "attachment",
  "portal",
  "integration",
  "admin",
];

function categoryBadgeClass(category: Exclude<AuditCategory, "all">): string {
  switch (category) {
    case "auth":
      return "badge badge-neutral";
    case "approval":
      return "badge badge-success";
    case "portal":
      return "badge badge-danger";
    case "integration":
      return "badge badge-warning";
    default:
      return "badge badge-accent";
  }
}

function buildQueryUrl(
  basePath: string,
  filters: AdminAuditViewerProps["filters"],
  page?: number,
) {
  const qs = new URLSearchParams();
  if (filters.keyword) qs.set("keyword", filters.keyword);
  if (filters.category && filters.category !== "all") qs.set("category", filters.category);
  if (filters.action) qs.set("action", filters.action);
  if (filters.actorId) qs.set("actorId", filters.actorId);
  if (filters.dateFrom) qs.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) qs.set("dateTo", filters.dateTo);
  if (page && page > 1) qs.set("page", String(page));
  const encoded = qs.toString();
  return encoded ? `${basePath}?${encoded}` : basePath;
}

export function AdminAuditViewer({
  items,
  total,
  page,
  pageSize,
  totalPages,
  actors,
  filters,
}: AdminAuditViewerProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const exportHref = buildQueryUrl("/api/admin/audit/export", filters);
  const hasFilters = Boolean(
    filters.keyword ||
      filters.category !== "all" ||
      filters.action ||
      filters.actorId ||
      filters.dateFrom ||
      filters.dateTo,
  );

  const actionOptions = Object.entries(auditActionMeta).filter(
    ([, meta]) => filters.category === "all" || meta.category === filters.category,
  );

  return (
    <div className="audit-viewer-stack">
      <section className="list-panel" aria-labelledby="audit-filter-title">
        <div className="filter-panel-head">
          <h2 id="audit-filter-title">多维筛选与导出</h2>
          <div className="page-header-actions">
            <a className="secondary-btn" href={exportHref} download>
              导出当前 CSV（最多 2000 条）
            </a>
          </div>
        </div>

        <form method="get" action="/admin/audit" className="filter-bar-grid">
          <label className="filter-field filter-field-wide">
            <span>关键词检索</span>
            <input
              type="search"
              name="keyword"
              defaultValue={filters.keyword}
              placeholder="搜索操作人、公文标题、动作或详情内容"
            />
          </label>

          <label className="filter-field">
            <span>事件类别</span>
            <select name="category" defaultValue={filters.category}>
              {categoryOrder.map((cat) => (
                <option key={cat} value={cat}>
                  {auditCategoryLabels[cat]}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>具体动作</span>
            <select name="action" defaultValue={filters.action}>
              <option value="">全部动作</option>
              {actionOptions.map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>操作人</span>
            <select name="actorId" defaultValue={filters.actorId}>
              <option value="">全部操作人</option>
              {actors.map((actor) => (
                <option key={actor.id} value={actor.id}>
                  {actor.name}（{actor.email}）
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>开始日期</span>
            <input type="date" name="dateFrom" defaultValue={filters.dateFrom} />
          </label>

          <label className="filter-field">
            <span>结束日期</span>
            <input type="date" name="dateTo" defaultValue={filters.dateTo} />
          </label>

          <div className="filter-actions-row">
            <button type="submit" className="inline-action-btn">
              筛选日志
            </button>
            {hasFilters ? (
              <Link className="secondary-btn" href="/admin/audit">
                重置条件
              </Link>
            ) : null}
          </div>
        </form>
      </section>

      <section className="list-panel" aria-labelledby="audit-table-title">
        <div className="filter-panel-head">
          <h2 id="audit-table-title">
            审计流水记录（共 <span className="tabular-nums">{total}</span> 条，第{" "}
            <span className="tabular-nums">
              {page} / {totalPages}
            </span>{" "}
            页）
          </h2>
          <small className="filter-summary-note">
            每页展示 <span className="tabular-nums">{pageSize}</span> 条，按时间倒序排列
          </small>
        </div>

        {items.length === 0 ? (
          <p className="empty-state">当前筛选条件下暂无匹配的审计日志记录。</p>
        ) : (
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>操作时间</th>
                  <th>类别与动作</th>
                  <th>操作人</th>
                  <th>关联公文</th>
                  <th>详情摘要</th>
                  <th className="audit-col-action">明细</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <tr key={item.id}>
                      <td className="tabular-nums audit-time-cell">{item.createdAt}</td>
                      <td>
                        <div className="audit-action-cell">
                          <span className={categoryBadgeClass(item.category)}>
                            {auditCategoryLabels[item.category]}
                          </span>
                          <strong>{item.actionLabel}</strong>
                          <code className="audit-code-tag">{item.action}</code>
                        </div>
                      </td>
                      <td>
                        <div className="audit-actor-cell">
                          <strong>{item.actorName}</strong>
                          {item.actorEmail ? <small>{item.actorEmail}</small> : null}
                        </div>
                      </td>
                      <td>
                        {item.documentId ? (
                          <Link className="item-title-link" href={`/documents/${item.documentId}`}>
                            {item.documentTitle || "查看关联公文"}
                          </Link>
                        ) : (
                          <span className="audit-muted">—</span>
                        )}
                      </td>
                      <td className="audit-summary-cell">
                        <span>{item.detailSummary}</span>
                        {isExpanded ? (
                          <pre className="audit-json-pre">
                            {JSON.stringify(item.details, null, 2)}
                          </pre>
                        ) : null}
                      </td>
                      <td className="audit-col-action">
                        <button
                          type="button"
                          className="secondary-btn audit-detail-btn"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        >
                          {isExpanded ? "收起" : "详情"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 ? (
          <nav className="audit-pagination" aria-label="审计日志分页">
            <span className="tabular-nums">
              第 {page} 页 / 共 {totalPages} 页
            </span>
            <div className="form-actions">
              {page > 1 ? (
                <Link
                  className="secondary-btn"
                  href={buildQueryUrl("/admin/audit", filters, page - 1)}
                >
                  上一页
                </Link>
              ) : (
                <span className="secondary-btn is-disabled">上一页</span>
              )}
              {page < totalPages ? (
                <Link
                  className="secondary-btn"
                  href={buildQueryUrl("/admin/audit", filters, page + 1)}
                >
                  下一页
                </Link>
              ) : (
                <span className="secondary-btn is-disabled">下一页</span>
              )}
            </div>
          </nav>
        ) : null}
      </section>
    </div>
  );
}
