import { beforeEach, describe, expect, it, vi } from "vitest";

const { cookiesMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  cookiesMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

import { getCurrentSession, mapProfileRoleToAppRole, resolveSessionFromSupabaseUser } from "@/lib/auth";
import { loginAction, loginWithClient, logoutAction, logoutWithClient } from "@/lib/auth-actions";

beforeEach(() => {
  vi.clearAllMocks();
});

class RedirectError extends Error {
  digest: string;

  constructor(path: string) {
    super(`NEXT_REDIRECT:${path}`);
    this.digest = `NEXT_REDIRECT;replace;${path};307;`;
  }
}

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new RedirectError(path);
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("auth actions", () => {
  it("登录成功后使用 Supabase Auth 并重定向到工作台", async () => {
    const signInWithPassword = vi.fn().mockResolvedValue({ error: null });
    const formData = new FormData();
    formData.set("email", "admin@example.com");
    formData.set("password", "oa-mvp-password");

    await expect(loginWithClient(formData, { auth: { signInWithPassword, signOut: vi.fn() } })).rejects.toMatchObject({
      digest: expect.stringContaining("/workbench"),
    });

    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "admin@example.com",
      password: "oa-mvp-password",
    });
  });

  it("登录失败时回到登录页错误态且不会假成功跳转", async () => {
    const signInWithPassword = vi.fn().mockResolvedValue({ error: { message: "Invalid login credentials" } });
    const formData = new FormData();
    formData.set("email", "admin@example.com");
    formData.set("password", "wrong-password");

    await expect(loginWithClient(formData, { auth: { signInWithPassword, signOut: vi.fn() } })).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=invalid"),
    });
  });

  it("缺少 Supabase 配置时登录 action 回到配置错误态", async () => {
    createSupabaseServerClientMock.mockRejectedValueOnce(Object.assign(new Error("Supabase config missing"), { code: "SUPABASE_CONFIG_MISSING" }));
    const formData = new FormData();
    formData.set("email", "admin@example.com");
    formData.set("password", "oa-mvp-password");

    await expect(loginAction(formData)).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=config"),
    });
  });

  it("缺少 Supabase 配置时退出 action 也安全回到登录页", async () => {
    createSupabaseServerClientMock.mockRejectedValueOnce(Object.assign(new Error("Supabase config missing"), { code: "SUPABASE_CONFIG_MISSING" }));

    await expect(logoutAction()).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=config"),
    });
  });

  it("退出登录调用 Supabase signOut 并回到登录页", async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });

    await expect(logoutWithClient({ auth: { signInWithPassword: vi.fn(), signOut } })).rejects.toMatchObject({
      digest: expect.stringContaining("/login"),
    });

    expect(signOut).toHaveBeenCalled();
  });

  it("退出登录失败时记录诊断信息但仍安全回到登录页", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const signOut = vi.fn().mockResolvedValue({ error: { message: "Auth session missing" } });

    await expect(logoutWithClient({ auth: { signInWithPassword: vi.fn(), signOut } })).rejects.toMatchObject({
      digest: expect.stringContaining("/login"),
    });

    expect(consoleWarn).toHaveBeenCalledWith("auth.sign_out_failed", { message: "Auth session missing" });
    consoleWarn.mockRestore();
  });
});

describe("resolveSessionFromSupabaseUser", () => {
  it("从 Supabase user、profile 和 roles 映射管理员会话", async () => {
    const session = await resolveSessionFromSupabaseUser(
      {
        id: "00000000-0000-0000-0000-000000000003",
        email: "admin@example.com",
      },
      async (userId: string) => {
        expect(userId).toBe("00000000-0000-0000-0000-000000000003");
        return {
          data: {
            id: "20000000-0000-0000-0000-000000000003",
            name: "行政管理员",
            email: "admin@example.com",
            profile_roles: [{ roles: { key: "admin" } }],
          },
          error: null,
        };
      },
    );

    expect(session).toEqual({
      user: {
        id: "20000000-0000-0000-0000-000000000003",
        name: "行政管理员",
        email: "admin@example.com",
        role: "admin",
      },
    });
  });

  it("将数据库 department_manager 角色映射为应用 manager 角色", () => {
    expect(mapProfileRoleToAppRole("department_manager")).toBe("manager");
  });

  it("profile 查询失败时记录可诊断信息但不泄漏用户邮箱", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await expect(
      resolveSessionFromSupabaseUser(
        {
          id: "00000000-0000-0000-0000-000000000003",
          email: "admin@example.com",
        },
        async () => ({ data: null, error: { message: "permission denied for profiles" } }),
      ),
    ).resolves.toEqual({ user: null });

    expect(consoleWarn).toHaveBeenCalledWith("auth.profile_lookup_failed", {
      reason: "query_error",
      message: "permission denied for profiles",
      userId: "00000000-0000-0000-0000-000000000003",
    });
    expect(JSON.stringify(consoleWarn.mock.calls)).not.toContain("admin@example.com");
    consoleWarn.mockRestore();
  });

  it("profile 缺少有效角色时记录结构化原因", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await resolveSessionFromSupabaseUser(
      {
        id: "00000000-0000-0000-0000-000000000004",
        email: "manager@example.com",
      },
      async () => ({
        data: {
          id: "20000000-0000-0000-0000-000000000004",
          name: "部门主管",
          email: "manager@example.com",
          profile_roles: [],
        },
        error: null,
      }),
    );

    expect(consoleWarn).toHaveBeenCalledWith("auth.profile_lookup_failed", {
      reason: "missing_role",
      userId: "00000000-0000-0000-0000-000000000004",
    });
    consoleWarn.mockRestore();
  });

  it("停用账号在会话解析阶段被直接拒绝", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await expect(
      resolveSessionFromSupabaseUser(
        { id: "00000000-0000-0000-0000-000000000009", email: "disabled@example.com" },
        async () => ({
          data: {
            id: "20000000-0000-0000-0000-000000000009",
            name: "已停用员工",
            email: "disabled@example.com",
            status: "disabled",
            profile_roles: [{ roles: { key: "employee" } }],
          },
          error: null,
        }),
      ),
    ).resolves.toEqual({ user: null });

    expect(consoleWarn).toHaveBeenCalledWith("auth.profile_lookup_failed", {
      reason: "account_disabled",
      userId: "00000000-0000-0000-0000-000000000009",
    });
    consoleWarn.mockRestore();
  });

  it("自定义业务角色线账号可作为普通办公身份正常登录", async () => {
    await expect(
      resolveSessionFromSupabaseUser(
        { id: "00000000-0000-0000-0000-000000000010", email: "finance@example.com" },
        async () => ({
          data: {
            id: "20000000-0000-0000-0000-000000000010",
            name: "财务专员",
            email: "finance@example.com",
            status: "active",
            profile_roles: [{ roles: { key: "finance" } }],
          },
          error: null,
        }),
      ),
    ).resolves.toEqual({
      user: {
        id: "20000000-0000-0000-0000-000000000010",
        name: "财务专员",
        email: "finance@example.com",
        role: "employee",
      },
    });
  });

  it("登录阶段检测到停用账号时立即登出并返回停用提示", async () => {
    const signInWithPassword = vi.fn().mockResolvedValue({ data: { user: { id: "u-disabled" } }, error: null });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { status: "disabled" }, error: null }),
        }),
      }),
    }));
    const formData = new FormData();
    formData.set("email", "disabled@example.com");
    formData.set("password", "oa-mvp-password");

    await expect(loginWithClient(formData, { auth: { signInWithPassword, signOut }, from })).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=disabled"),
    });
    expect(signOut).toHaveBeenCalled();
  });
});

describe("getCurrentSession", () => {
  it("缺少 Supabase 配置时返回未登录，避免受保护页面红屏", async () => {
    createSupabaseServerClientMock.mockRejectedValueOnce(Object.assign(new Error("Supabase config missing"), { code: "SUPABASE_CONFIG_MISSING" }));

    await expect(getCurrentSession()).resolves.toEqual({ user: null });
  });

  it("Supabase 没有 user 时，即使有 demo cookie，也返回未登录", async () => {
    cookiesMock.mockResolvedValueOnce({
      get: vi.fn().mockReturnValue({ value: "admin" }),
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
        }),
      },
    });

    await expect(getCurrentSession()).resolves.toEqual({ user: null });
  });

  it("Supabase user 有但 profile/role 不完整时，不回退 demo cookie", async () => {
    cookiesMock.mockResolvedValueOnce({
      get: vi.fn().mockReturnValue({ value: "manager" }),
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: "00000000-0000-0000-0000-000000000004",
              email: "manager@example.com",
            },
          },
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: "20000000-0000-0000-0000-000000000004",
                name: "部门主管",
                email: "manager@example.com",
                profile_roles: [],
              },
              error: null,
            }),
          }),
        }),
      }),
    });

    await expect(getCurrentSession()).resolves.toEqual({ user: null });
  });
});
