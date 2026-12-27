import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { documentStatusLabels } from "@/lib/approval";
import { getCurrentSession } from "@/lib/auth";
import {
  approvalDecisionLabel,
  documentUrgencyLabel,
  listDoneApprovalTasks,
  loadDocumentTemplateMap,
} from "@/lib/document-queries";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import { collectTemplateOptions, filterTasksByCriteria } from "@/lib/list-filters";
import { roleLabels } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type DoneTasksPageProps = {
  searchParams?: Promise<{
    keyword?: string;
    decision?: string;
    urgency?: string;
    template?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
};

export default async function DoneTasksPage({ searchParams }: DoneTasksPageProps) {
  const [session, params] = await Promise.all([getCurrentSession(), searchParams]);

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到已办业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  const allItems = await listDoneApprovalTasks(supabase, session.user.id);
  const templateMap = await loadDocumentTemplateMap(
    supabase,
    allItems.map((item) => item.documentId),
  );
  const templateOptions = collectTemplateOptions(templateMap);

  const keyword = params?.keyword?.trim() ?? "";
  const decision = params?.decision?.trim() || "all";
  const urgency = (params?.urgency?.trim() || "all") as DocumentUrgency | "all";
  const templateKey = params?.template?.trim() || "all";
  const dateFrom = params?.dateFrom?.trim() ?? "";
  const dateTo = params?.dateTo?.trim() ?? "";
  const hasFilter = Boolean(
    keyword || decision !== "all" || urgency !== "all" || templateKey !== "all" || dateFrom || dateTo,
  );

  const items = filterTasksByCriteria(
    allItems,
    { keyword, decision, urgency, templateKey, dateFrom, dateTo },
    templateMap,
  );

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} user={session.user} currentPath="/tasks/done" />
      <section className="workbench document-page" aria-labelledby="done-title">
        <header className="page-header">
          <div>
            <h1 id="done-title">已办事项</h1>
            <p className="intro">仅展示当前用户已经通过、退回或转办的真实审批任务，支持按处理结果与时间筛选。</p>
          </div>
          <div className="page-header-actions">
            <span className="identity-pill">
              当前身份：<strong>{session.user.name}</strong> · {roleLabels[session.user.role]}
            </span>
          </div>
        </header>

        <section className="list-filter-card" aria-label="已办事项筛选">
          <form method="get" action="/tasks/done" className="filter-bar-grid">
            <label className="filter-field filter-field-wide">
              <span>关键词</span>
              <input
                type="search"
                name="keyword"
                defaultValue={keyword}
                placeholder="搜索公文标题、发起人、审批节点或流程模板"
              />
            </label>
            <label className="filter-field">
              <span>处理结果</span>
              <select name="decision" defaultValue={decision}>
                <option value="all">全部结果</option>
                <option value="approved">已通过</option>
                <option value="rejected">已退回起草</option>
                <option value="returned">已退回历史节点</option>
                <option value="transferred">已转办</option>
              </select>
            </label>
            <label className="filter-field">
              <span>紧急程度</span>
              <select name="urgency" defaultValue={urgency}>
                <option value="all">全部紧急程度</option>
                <option value="normal">{urgencyLabels.normal}</option>
                <option value="urgent">{urgencyLabels.urgent}</option>
                <option value="critical">{urgencyLabels.critical}</option>
              </select>
            </label>
            {templateOptions.length > 0 ? (
              <label className="filter-field">
                <span>流程模板</span>
                <select name="template" defaultValue={templateKey}>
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
              <span>处理日期起</span>
              <input type="date" name="dateFrom" defaultValue={dateFrom} />
            </label>
            <label className="filter-field">
              <span>处理日期止</span>
              <input type="date" name="dateTo" defaultValue={dateTo} />
            </label>
            <div className="filter-actions-row">
              <button type="submit" className="inline-action-btn">
                筛选
              </button>
              <span className="filter-hit-count tabular-nums">
                显示 {items.length} / {allItems.length} 条
              </span>
              {hasFilter ? (
                <Link className="secondary-btn" href="/tasks/done">
                  重置筛选
                </Link>
              ) : null}
            </div>
          </form>
        </section>

        <ul className="item-list">
          {items.map((item) => {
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
                  <span className="badge badge-neutral">{documentStatusLabels[item.status]}</span>
                  <span className="badge badge-neutral">{documentUrgencyLabel(item.urgency)}</span>
                  <span
                    className={
                      item.decision === "rejected" || item.decision === "returned"
                        ? "badge badge-danger"
                        : item.decision === "transferred"
                          ? "badge badge-neutral"
                          : "badge badge-success"
                    }
                  >
                    {approvalDecisionLabel(item.decision)}
                  </span>
                </div>
                <small className="tabular-nums">
                  发起人：{item.creatorName} · 处理时间：{item.handledAt}
                </small>
                {item.decision === "rejected" ? (
                  <p className="item-note">已驳回到起草，发起人重新编辑后可再次提交</p>
                ) : (
                  <div className="form-actions">
                    <Link className="text-action" href={`/documents/${item.documentId}`}>
                      查看详情
                    </Link>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {allItems.length === 0 ? (
          <p className="empty-state">当前用户暂无已办。</p>
        ) : items.length === 0 ? (
          <p className="empty-state">当前筛选条件下暂无匹配的已办记录。</p>
        ) : null}
      </section>
    </main>
  );
}
