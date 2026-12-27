import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="auth-shell">
      <section className="login-card" aria-labelledby="not-found-title">
        <p className="eyebrow">ACCESS OR ROUTE UNAVAILABLE</p>
        <h1 id="not-found-title">页面不存在或无权访问</h1>
        <p className="intro">你访问的页面不存在，或当前账号角色没有对应权限。</p>
        <div className="hero-actions">
          <Link href="/workbench">返回工作台</Link>
          <Link className="secondary-btn" href="/login">切换账号</Link>
        </div>
      </section>
    </main>
  );
}
