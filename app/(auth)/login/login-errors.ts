export const loginErrors: Record<string, string> = {
  config: "Supabase 本地配置缺失，请设置 NEXT_PUBLIC_SUPABASE_URL 和 NEXT_PUBLIC_SUPABASE_ANON_KEY 后重试。",
  invalid: "邮箱或密码不正确，请检查后重试。",
  disabled: "该账号已被管理员停用，无法登录，请联系管理员处理。",
};
