"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RemindButton } from "@/components/remind-button";
import { documentStatusLabels, type DocumentStatus } from "@/lib/approval";
import type { CcDocumentItem } from "@/lib/cc-remind";
import type { ApprovalTaskListItem, DocumentListItem } from "@/lib/document-queries";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import {
  collectTemplateOptions,
  filterCcDocumentsByCriteria,
  filterDocumentsByCriteria,
  filterTasksByCriteria,
  type TemplateLabelMap,
} from "@/lib/list-filters";

const DOCUMENT_STATUS_OPTIONS: Array<{ value: DocumentStatus | "all"; label: string }> = [
  { value: "all", label: "全部状态" },
  { value: "draft", label: documentStatusLabels.draft },
  { value: "in_review", label: documentStatusLabels.in_review },
  { value: "in_department_review", label: documentStatusLabels.in_department_review },
  { value: "in_final_review", label: documentStatusLabels.in_final_review },
  { value: "approved", label: documentStatusLabels.approved },
  { value: "withdrawn", label: documentStatusLabels.withdrawn },
  { value: "rejected", label: documentStatusLabels.rejected },
];

const DRAFT_STATUS_OPTIONS: Array<{ value: DocumentStatus | "all"; label: string }> = [
  { value: "all", label: "全部草稿状态" },
  { value: "draft", label: documentStatusLabels.draft },
  { value: "withdrawn", label: documentStatusLabels.withdrawn },
];

const URGENCY_OPTIONS: Array<{ value: DocumentUrgency | "all"; label: string }> = [
  { value: "all", label: "全部紧急程度" },
  { value: "normal", label: urgencyLabels.normal },
  { value: "urgent", label: urgencyLabels.urgent },
  { value: "critical", label: urgencyLabels.critical },
];

export function FilterableMyDocumentsList({
  items,
  templateMap,
  withdrawAction,
}: {
  items: DocumentListItem[];
  templateMap: TemplateLabelMap;
  withdrawAction: (formData: FormData) => Promise<void>;
}) {
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<DocumentStatus | "all">("all");
  const [urgency, setUrgency] = useState<DocumentUrgency | "all">("all");
  const [templateKey, setTemplateKey] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const templateOptions = useMemo(() => collectTemplateOptions(templateMap), [templateMap]);
  const filtered = useMemo(
    () =>
      filterDocumentsByCriteria(
        items,
        { keyword, status, urgency, templateKey, dateFrom, dateTo },
        templateMap,
      ),
    [items, keyword, status, urgency, templateKey, dateFrom, dateTo, templateMap],
  );
  const hasFilter = Boolean(
    keyword || status !== "all" || urgency !== "all" || templateKey !== "all" || dateFrom || dateTo,
  );

  function resetFilters() {
    setKeyword("");
    setStatus("all");
    setUrgency("all");
    setTemplateKey("all");
    setDateFrom("");
    setDateTo("");
  }

  return (
    <>
      <section className="list-filter-card" aria-label="我发起的公文筛选">
        <div className="filter-bar-grid">
          <label className="filter-field filter-field-wide">
            <span>关键词</span>
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索公文标题、当前节点或流程模板"
            />
          </label>
          <label className="filter-field">
            <span>审批状态</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as DocumentStatus | "all")}>
              {DOCUMENT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>紧急程度</span>
            <select value={urgency} onChange={(e) => setUrgency(e.target.value as DocumentUrgency | "all")}>
              {URGENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {templateOptions.length > 0 ? (
            <label className="filter-field">
              <span>流程模板</span>
              <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
                <option value="all">全部模板</option>
                {templateOptions.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="filter-field">
            <span>更新日期起</span>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </label>
          <label className="filter-field">
            <span>更新日期止</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </label>
          <div className="filter-actions-row">
            <span className="filter-hit-count tabular-nums">
              显示 {filtered.length} / {items.length} 条
            </span>
            {hasFilter ? (
              <button type="button" className="secondary-btn" onClick={resetFilters}>
                重置筛选
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <ul className="item-list">
        {filtered.map((item) => {
          const tpl = templateMap[item.id];
          return (
            <li key={item.id}>
              <strong>
                <Link className="item-title-link" href={`/documents/${item.id}`}>
                  {item.title}
                </Link>
              </strong>
              <div className="item-meta-row">
                {tpl ? <span className="badge badge-neutral">{tpl.name}</span> : null}
                {item.currentStep !== documentStatusLabels[item.status] ? (
                  <span className="badge badge-neutral">{item.currentStep}</span>
                ) : null}
                <span className={item.status === "approved" ? "badge badge-success" : "badge badge-accent"}>
                  {documentStatusLabels[item.status]}
                </span>
                <span className="badge badge-neutral">{urgencyLabels[item.urgency] ?? urgencyLabels.normal}</span>
              </div>
              <small className="tabular-nums">
                发起人：{item.creatorName} · 更新时间：{item.updatedAt}
              </small>
              <div className="form-actions">
                <Link className="text-action" href={`/documents/${item.id}`}>
                  查看详情
                </Link>
                {item.status === "in_department_review" ||
                item.status === "in_final_review" ||
                item.status === "in_review" ? (
                  <RemindButton documentId={item.id} compact />
                ) : null}
                {item.canWithdraw ? (
                  <form action={withdrawAction}>
                    <input type="hidden" name="documentId" value={item.id} />
                    <button type="submit" className="inline-action-btn danger-btn">
                      撤回
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {items.length === 0 ? (
        <p className="empty-state">当前用户暂无我发起的公文。</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">当前筛选条件下暂无匹配的公文，可点击「重置筛选」查看全部。</p>
      ) : null}
    </>
  );
}

export function FilterableDraftDocumentsList({
  items,
  templateMap,
  submitAction,
}: {
  items: DocumentListItem[];
  templateMap: TemplateLabelMap;
  submitAction: (formData: FormData) => Promise<void>;
}) {
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<DocumentStatus | "all">("all");
  const [urgency, setUrgency] = useState<DocumentUrgency | "all">("all");
  const [templateKey, setTemplateKey] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const templateOptions = useMemo(() => collectTemplateOptions(templateMap), [templateMap]);
  const filtered = useMemo(
    () =>
      filterDocumentsByCriteria(
        items,
        { keyword, status, urgency, templateKey, dateFrom, dateTo },
        templateMap,
      ),
    [items, keyword, status, urgency, templateKey, dateFrom, dateTo, templateMap],
  );
  const hasFilter = Boolean(
    keyword || status !== "all" || urgency !== "all" || templateKey !== "all" || dateFrom || dateTo,
  );

  return (
    <>
      <section className="list-filter-card" aria-label="草稿箱筛选">
        <div className="filter-bar-grid">
          <label className="filter-field filter-field-wide">
            <span>关键词</span>
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索草稿标题或流程模板"
            />
          </label>
          <label className="filter-field">
            <span>草稿状态</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as DocumentStatus | "all")}>
              {DRAFT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>紧急程度</span>
            <select value={urgency} onChange={(e) => setUrgency(e.target.value as DocumentUrgency | "all")}>
              {URGENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {templateOptions.length > 0 ? (
            <label className="filter-field">
              <span>流程模板</span>
              <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
                <option value="all">全部模板</option>
                {templateOptions.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="filter-field">
            <span>更新日期起</span>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </label>
          <label className="filter-field">
            <span>更新日期止</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </label>
          <div className="filter-actions-row">
            <span className="filter-hit-count tabular-nums">
              显示 {filtered.length} / {items.length} 条
            </span>
            {hasFilter ? (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setKeyword("");
                  setStatus("all");
                  setUrgency("all");
                  setTemplateKey("all");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                重置筛选
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <ul className="item-list">
        {filtered.map((item) => {
          const tpl = templateMap[item.id];
          return (
            <li key={item.id}>
              <strong>
                <Link className="item-title-link" href={`/documents/${item.id}`}>
                  {item.title}
                </Link>
              </strong>
              <div className="item-meta-row">
                {tpl ? <span className="badge badge-neutral">{tpl.name}</span> : null}
                {item.currentStep !== documentStatusLabels[item.status] ? (
                  <span className="badge badge-neutral">{item.currentStep}</span>
                ) : null}
                <span className="badge badge-accent">{documentStatusLabels[item.status]}</span>
                <span className="badge badge-neutral">{urgencyLabels[item.urgency] ?? urgencyLabels.normal}</span>
              </div>
              <small className="tabular-nums">
                发起人：{item.creatorName} · 更新时间：{item.updatedAt}
              </small>
              <div className="form-actions">
                <Link className="text-action" href={`/documents/${item.id}`}>
                  查看详情
                </Link>
                {item.canSubmit ? (
                  <form action={submitAction}>
                    <input type="hidden" name="documentId" value={item.id} />
                    <button type="submit" className="inline-action-btn">
                      提交审批
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {items.length === 0 ? (
        <p className="empty-state">当前用户暂无草稿。</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">当前筛选条件下暂无匹配的草稿。</p>
      ) : null}
    </>
  );
}

export function FilterableTodoTasksList({
  items,
  templateMap,
  approveAction,
  rejectAction,
}: {
  items: ApprovalTaskListItem[];
  templateMap: TemplateLabelMap;
  approveAction: (formData: FormData) => Promise<void>;
  rejectAction: (formData: FormData) => Promise<void>;
}) {
  const [keyword, setKeyword] = useState("");
  const [urgency, setUrgency] = useState<DocumentUrgency | "all">("all");
  const [templateKey, setTemplateKey] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const templateOptions = useMemo(() => collectTemplateOptions(templateMap), [templateMap]);
  const filtered = useMemo(
    () =>
      filterTasksByCriteria(
        items,
        { keyword, urgency, templateKey, dateFrom, dateTo },
        templateMap,
      ),
    [items, keyword, urgency, templateKey, dateFrom, dateTo, templateMap],
  );
  const hasFilter = Boolean(keyword || urgency !== "all" || templateKey !== "all" || dateFrom || dateTo);

  return (
    <>
      <section className="list-filter-card" aria-label="待办事项筛选">
        <div className="filter-bar-grid">
          <label className="filter-field filter-field-wide">
            <span>关键词</span>
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索公文标题、发起人、审批节点或流程模板"
            />
          </label>
          <label className="filter-field">
            <span>紧急程度</span>
            <select value={urgency} onChange={(e) => setUrgency(e.target.value as DocumentUrgency | "all")}>
              {URGENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {templateOptions.length > 0 ? (
            <label className="filter-field">
              <span>流程模板</span>
              <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
                <option value="all">全部模板</option>
                {templateOptions.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="filter-field">
            <span>到达日期起</span>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </label>
          <label className="filter-field">
            <span>到达日期止</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </label>
          <div className="filter-actions-row">
            <span className="filter-hit-count tabular-nums">
              显示 {filtered.length} / {items.length} 条
            </span>
            {hasFilter ? (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setKeyword("");
                  setUrgency("all");
                  setTemplateKey("all");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                重置筛选
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <ul className="item-list">
        {filtered.map((item) => {
          const tpl = templateMap[item.documentId];
          return (
            <li key={item.id}>
              <strong>
                <Link className="item-title-link" href={`/documents/${item.documentId}`}>
                  {item.title}
                </Link>
              </strong>
              <div className="item-meta-row">
                {tpl ? <span className="badge badge-neutral">{tpl.name}</span> : null}
                <span className="badge badge-accent">{item.currentStep}</span>
                <span className="badge badge-warning">{documentStatusLabels[item.status]}</span>
                <span className="badge badge-neutral">{urgencyLabels[item.urgency] ?? urgencyLabels.normal}</span>
              </div>
              <small className="tabular-nums">
                发起人：{item.creatorName} · 提交时间：{item.handledAt}
              </small>
              <div className="approval-actions">
                <Link className="text-action" href={`/documents/${item.documentId}`}>
                  查看详情
                </Link>
                <form action={approveAction} className="approval-actions">
                  <input type="hidden" name="taskId" value={item.id} />
                  <input name="comment" placeholder="填写审批意见（通过选填，驳回必填）" />
                  <button type="submit">通过</button>
                  <button type="submit" formAction={rejectAction} className="danger-btn">
                    驳回
                  </button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
      {items.length === 0 ? (
        <p className="empty-state">当前用户暂无待办。</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">当前筛选条件下暂无匹配的待办事项。</p>
      ) : null}
    </>
  );
}

export function FilterableCcDocumentsList({
  items,
  templateMap,
  markReadAction,
}: {
  items: CcDocumentItem[];
  templateMap: TemplateLabelMap;
  markReadAction: (formData: FormData) => Promise<void>;
}) {
  const [keyword, setKeyword] = useState("");
  const [readState, setReadState] = useState<"all" | "unread" | "read">("all");
  const [source, setSource] = useState<"all" | "workflow" | "manual">("all");
  const [status, setStatus] = useState<DocumentStatus | "all">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const filtered = useMemo(
    () =>
      filterCcDocumentsByCriteria(
        items,
        { keyword, readState, source, status, dateFrom, dateTo },
        templateMap,
      ),
    [items, keyword, readState, source, status, dateFrom, dateTo, templateMap],
  );
  const hasFilter = Boolean(
    keyword || readState !== "all" || source !== "all" || status !== "all" || dateFrom || dateTo,
  );

  return (
    <>
      <section className="list-filter-card" aria-label="抄送我的筛选">
        <div className="filter-bar-grid">
          <label className="filter-field filter-field-wide">
            <span>关键词</span>
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索公文标题、发起人或当前节点"
            />
          </label>
          <label className="filter-field">
            <span>阅览状态</span>
            <select
              value={readState}
              onChange={(e) => setReadState(e.target.value as "all" | "unread" | "read")}
            >
              <option value="all">全部</option>
              <option value="unread">未阅</option>
              <option value="read">已阅</option>
            </select>
          </label>
          <label className="filter-field">
            <span>抄送来源</span>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as "all" | "workflow" | "manual")}
            >
              <option value="all">全部来源</option>
              <option value="workflow">流程自动抄送</option>
              <option value="manual">手动抄送</option>
            </select>
          </label>
          <label className="filter-field">
            <span>公文状态</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as DocumentStatus | "all")}>
              {DOCUMENT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>抄送日期起</span>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </label>
          <label className="filter-field">
            <span>抄送日期止</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </label>
          <div className="filter-actions-row">
            <span className="filter-hit-count tabular-nums">
              显示 {filtered.length} / {items.length} 条
            </span>
            {hasFilter ? (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setKeyword("");
                  setReadState("all");
                  setSource("all");
                  setStatus("all");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                重置筛选
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <ul className="item-list">
        {filtered.map((item) => {
          const tpl = templateMap[item.documentId];
          return (
            <li key={item.id}>
              <strong>
                <Link className="item-title-link" href={`/documents/${item.documentId}`}>
                  {item.title}
                </Link>
              </strong>
              <div className="item-meta-row">
                <span className={item.read ? "badge badge-neutral" : "badge badge-warning"}>
                  {item.read ? "已阅" : "未阅"}
                </span>
                <span className="badge badge-neutral">
                  {item.source === "workflow" ? "流程自动抄送" : "手动抄送"}
                </span>
                {tpl ? <span className="badge badge-neutral">{tpl.name}</span> : null}
                <span className="badge badge-accent">{documentStatusLabels[item.status]}</span>
                <span className="badge badge-neutral">{item.currentStep}</span>
                <span className="badge badge-neutral">{urgencyLabels[item.urgency] ?? urgencyLabels.normal}</span>
              </div>
              <small className="tabular-nums">
                发起人：{item.creatorName} · 抄送时间：{item.createdAt}
              </small>
              <div className="form-actions">
                <Link className="text-action" href={`/documents/${item.documentId}`}>
                  查看只读详情
                </Link>
                {!item.read ? (
                  <form action={markReadAction}>
                    <input type="hidden" name="documentId" value={item.documentId} />
                    <button type="submit" className="secondary-btn">
                      标记已阅
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {items.length === 0 ? (
        <p className="empty-state">当前暂无抄送给您的公文。</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">当前筛选条件下暂无匹配的抄送公文。</p>
      ) : null}
    </>
  );
}
