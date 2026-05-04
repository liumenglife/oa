import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { itemStatusLabel, visibleWorkbenchItems } from "@/lib/workbench";

export default async function TodoTasksPage() {
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到待办业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = visibleWorkbenchItems(session.user, "todo");

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} />
      <section className="workbench document-page" aria-labelledby="todo-title">
        <p className="eyebrow">Todo Tasks</p>
        <h1 id="todo-title">待办事项</h1>
        <p className="intro">仅展示分配给当前 demo 角色的本地模拟待办，不代表真实数据库查询已完成。审批动作将在 Task 10 接入真实流程。</p>
        <ul className="item-list">
          {items.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <span>{item.step} · {itemStatusLabel(item)}</span>
              <small>{item.creator} · {item.updatedAt}</small>
              <Link className="text-action" href={`/documents/${item.id}`}>查看详情</Link>
            </li>
          ))}
        </ul>
        {items.length === 0 ? <p className="empty-state">当前角色暂无本地模拟待办。</p> : null}
      </section>
    </main>
  );
}
