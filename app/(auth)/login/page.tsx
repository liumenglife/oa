export default function LoginPage() {
  return (
    <main className="auth-shell">
      <section className="login-card" aria-labelledby="login-title">
        <p className="eyebrow">Supabase Auth Reserved</p>
        <h1 id="login-title">登录 OA MVP</h1>
        <p className="intro">
          这里预留 Supabase Auth 登录入口。当前 Task 3 仅提供 demo-only 表单骨架，不声明真实登录流程已经完成。
        </p>
        <form className="login-form">
          <label>
            邮箱
            <input type="email" name="email" placeholder="name@company.com" autoComplete="email" />
          </label>
          <label>
            密码
            <input type="password" name="password" placeholder="请输入密码" autoComplete="current-password" />
          </label>
          <button type="button">登录预留</button>
        </form>
      </section>
    </main>
  );
}
