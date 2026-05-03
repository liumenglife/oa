import Link from "next/link";
import { Sidebar } from "@/components/sidebar";
import { getDemoSession } from "@/lib/auth";
import { itemStatusLabel, visibleWorkbenchItems } from "@/lib/workbench";

export default async function DraftDocumentsPage() {
  const session = await getDemoSession();

  if (!session.user) {
    return (
      <main className="auth-shell">
        <section className="login-card" aria-labelledby="auth-required-title">
          <p className="eyebrow">Authentication Required</p>
          <h1 id="auth-required-title">请先登录</h1>
          <p className="intro">未认证用户不会看到草稿箱业务列表。</p>
          <div className="hero-actions">
            <Link href="/login">前往登录页</Link>
          </div>
        </section>
      </main>
    );
  }

  const items = visibleWorkbenchItems(session.user, "draft");

  return (
    <main className="app-shell">
      <Sidebar role={session.user.role} />
      <section className="workbench document-page" aria-labelledby="drafts-title">
        <p className="eyebrow">Draft Box</p>
        <h1 id="drafts-title">草稿箱</h1>
        <p className="intro">草稿箱只展示当前 demo 用户自己的本地模拟草稿。</p>
        <ul className="item-list">
          {items.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <span>{item.step} · {itemStatusLabel(item)}</span>
              <small>{item.creator} · {item.updatedAt}</small>
              <Link className="text-action" href="/documents/new">继续编辑</Link>
            </li>
          ))}
        </ul>
        {items.length === 0 ? <p className="empty-state">当前 demo 用户暂无草稿。</p> : null}
      </section>
    </main>
  );
}
