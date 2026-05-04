import { describe, expect, it, vi } from "vitest";

import type { AppSession } from "@/lib/auth";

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

import { requireAuthenticatedRole } from "./document-access";

describe("requireAuthenticatedRole", () => {
  it("未登录时重定向到登录页", () => {
    const session: AppSession = { user: null };

    expect(() => requireAuthenticatedRole(session)).toThrowError(/\/login/);
  });

  it("登录后返回会话中的角色", () => {
    const session: AppSession = {
      user: {
        id: "user-1",
        name: "普通员工",
        email: "employee@example.com",
        role: "employee",
      },
    };

    expect(requireAuthenticatedRole(session)).toBe("employee");
  });
});
