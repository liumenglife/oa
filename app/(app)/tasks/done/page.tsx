import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getCurrentSession } from "@/lib/auth";
import { itemStatusLabel, visibleWorkbenchItems } from "@/lib/workbench";

export default async function DoneTasksPage() {
  const session = await getCurrentSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到已办业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = visibleWorkbenchItems(session.user, "done");

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} />
      <section className="workbench document-page" aria-labelledby="done-title">
        <p className="eyebrow">Completed Tasks</p>
        <h1 id="done-title">已办事项</h1>
        <p className="intro">仅展示当前 demo 用户参与处理或发起过的本地模拟已办。</p>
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
        {items.length === 0 ? <p className="empty-state">当前角色暂无本地模拟已办。</p> : null}
      </section>
    </main>
  );
}
