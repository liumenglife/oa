import { PasswordInput } from "@/components/password-input";
import { loginAction } from "@/lib/auth-actions";
import { loginErrors } from "./login-errors";

type LoginPageProps = {
  searchParams?: Promise<{ error?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const error = params?.error ? loginErrors[params.error] : null;

  return (
    <main className="auth-shell">
      <section className="login-card" aria-labelledby="login-title">
        <h1 id="login-title">登录 OA MVP</h1>
        <p className="intro">
          使用本地 Supabase 种子账号登录，成功后进入角色化工作台。
        </p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <form action={loginAction} className="login-form">
          <label>
            邮箱
            <input type="email" name="email" placeholder="admin@example.com" autoComplete="email" required />
          </label>
          <label>
            密码
            <PasswordInput
              name="password"
              placeholder="请输入密码"
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit">登录</button>
        </form>
      </section>
    </main>
  );
}
