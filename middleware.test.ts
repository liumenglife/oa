import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const { createServerClientMock, getUserMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
  getUserMock: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

import { middleware } from "./middleware";

function fakeRequest(cookieEntries: { name: string; value: string }[]) {
  const store = new Map(cookieEntries.map((c) => [c.name, c.value]));
  return {
    cookies: {
      getAll: () => Array.from(store.entries()).map(([name, value]) => ({ name, value })),
      set: vi.fn((name: string, value: string) => {
        store.set(name, value);
      }),
      delete: vi.fn((name: string) => {
        store.delete(name);
      }),
    },
  } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  createServerClientMock.mockReturnValue({
    auth: { getUser: getUserMock },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("supabase session middleware", () => {
  it("skips auth check when request has no supabase cookies", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");

    await middleware(fakeRequest([]));

    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  it("clears stale sb-* cookies when refresh token is invalid or missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    getUserMock.mockResolvedValueOnce({
      data: { user: null },
      error: { code: "refresh_token_not_found", message: "Invalid Refresh Token: Refresh Token Not Found" },
    });

    const req = fakeRequest([
      { name: "sb-127-auth-token", value: "stale" },
      { name: "other-cookie", value: "keep" },
    ]);
    const res = await middleware(req);

    expect(req.cookies.delete).toHaveBeenCalledWith("sb-127-auth-token");
    expect(req.cookies.delete).not.toHaveBeenCalledWith("other-cookie");
    expect(res.cookies.get("sb-127-auth-token")?.value).toBe("");
  });
});
