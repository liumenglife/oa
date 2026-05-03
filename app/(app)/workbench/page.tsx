import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getDemoSession } from "@/lib/auth";

const summaryCards = [
  { label: "待办事项", value: "2", note: "部门主管审批与行政终审入口" },
  { label: "我发起的", value: "4", note: "草稿、审批中与已完成公文追踪" },
  { label: "消息通知", value: "3", note: "审批结果与流程状态变更提醒" },
];

export default async function WorkbenchPage() {
  const session = await getDemoSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">当前没有有效会话，工作台不会默认按员工身份开放菜单。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const { role } = session.user;

  return (
    <main className="app-shell">
      <Sidebar role={role} />
      <section className="workbench" aria-labelledby="workbench-title">
        <p className="eyebrow">Role-aware Workbench</p>
        <h1 id="workbench-title">工作台</h1>
        <p className="intro">
          当前以 {role} 角色展示可访问菜单。后续任务会接入真实公文数据、待办聚合和通知列表。
        </p>
        <div className="summary-grid">
          {summaryCards.map((card) => (
            <article className="summary-card" key={card.label}>
              <span>{card.label}</span>
              <strong>{card.value}</strong>
              <p>{card.note}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
