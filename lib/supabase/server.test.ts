import { afterEach, describe, expect, it, vi } from "vitest";

const cookiesMock = vi.hoisted(() => vi.fn());
const createServerClientMock = vi.hoisted(() => vi.fn((_url, _key, options) => ({ options })));

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

import { createSupabaseServerClient } from "./server";

type TestSupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>> & {
  options: {
    cookies: {
      setAll: (cookiesToSet: { name: string; value: string; options: { path: string } }[]) => void;
    };
  };
};

describe("createSupabaseServerClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("缺少 Supabase URL 或 anon key 时抛出可识别配置错误", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    await expect(createSupabaseServerClient()).rejects.toMatchObject({ code: "SUPABASE_CONFIG_MISSING" });
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("Server Component 只读 cookie 场景不会因刷新会话写 cookie 崩溃", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    cookiesMock.mockResolvedValueOnce({
      getAll: () => [{ name: "sb-test", value: "token" }],
      set: () => {
        throw new Error("Cookies can only be modified in a Server Action or Route Handler");
      },
    });

    const client = (await createSupabaseServerClient()) as TestSupabaseClient;

    expect(() =>
      client.options.cookies.setAll([{ name: "sb-test", value: "new-token", options: { path: "/" } }]),
    ).not.toThrow();
  });

  it("Server Action 或 Route Handler 可写 cookie 场景仍写回刷新后的 Supabase cookie", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    const set = vi.fn();
    cookiesMock.mockResolvedValueOnce({
      getAll: () => [],
      set,
    });

    const client = (await createSupabaseServerClient()) as TestSupabaseClient;
    client.options.cookies.setAll([{ name: "sb-test", value: "new-token", options: { path: "/" } }]);

    expect(set).toHaveBeenCalledWith("sb-test", "new-token", { path: "/" });
  });
});
