import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getDemoSession } from "@/lib/auth";
import { itemStatusLabel, visibleWorkbenchItems } from "@/lib/workbench";

export default async function MyDocumentsPage() {
  const session = await getDemoSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到我发起的业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = visibleWorkbenchItems(session.user, "mine");

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} />
      <section className="workbench document-page" aria-labelledby="mine-title">
        <p className="eyebrow">My Documents</p>
        <h1 id="mine-title">我发起的</h1>
        <p className="intro">员工只看到自己发起的本地模拟公文；manager/admin 同样按当前 demo 用户过滤。</p>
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
        {items.length === 0 ? <p className="empty-state">当前 demo 用户暂无我发起的公文。</p> : null}
      </section>
    </main>
  );
}
