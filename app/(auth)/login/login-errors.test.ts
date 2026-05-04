import { describe, expect, it } from "vitest";
import { loginErrors } from "./login-errors";

describe("loginErrors", () => {
  it("error=config 显示 Supabase 本地配置缺失说明", () => {
    expect(loginErrors.config).toBe("Supabase 本地配置缺失，请设置 NEXT_PUBLIC_SUPABASE_URL 和 NEXT_PUBLIC_SUPABASE_ANON_KEY 后重试。");
  });
});
