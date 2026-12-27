import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
}));

vi.mock("@/lib/admin", () => ({
  getAdminDashboardData: vi.fn(),
}));

import { getAdminDashboardData } from "@/lib/admin";
import { getCurrentSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadAdminPageData } from "./_data";

const mockedSession = vi.mocked(getCurrentSession);
const mockedCreateClient = vi.mocked(createSupabaseServerClient);
const mockedDashboard = vi.mocked(getAdminDashboardData);

beforeEach(() => {
  vi.clearAllMocks();
  mockedCreateClient.mockResolvedValue({} as Awaited<ReturnType<typeof createSupabaseServerClient>>);
  mockedDashboard.mockResolvedValue({ departments: [], positions: [], profiles: [], roles: [], permissions: [] });
});

describe("loadAdminPageData", () => {
  it("redirects unauthenticated users to login", async () => {
    mockedSession.mockResolvedValue({ user: null });

    await expect(loadAdminPageData()).rejects.toThrow("REDIRECT:/login");
    expect(mockedDashboard).not.toHaveBeenCalled();
  });

  it("blocks non-admin users before loading management data", async () => {
    mockedSession.mockResolvedValue({ user: { id: "manager-1", name: "主管", email: "m@example.com", role: "manager" } });

    await expect(loadAdminPageData()).rejects.toThrow("NOT_FOUND");
    expect(mockedDashboard).not.toHaveBeenCalled();
  });

  it("allows admins to load dashboard data", async () => {
    mockedSession.mockResolvedValue({ user: { id: "admin-1", name: "管理员", email: "admin@example.com", role: "admin" } });

    await expect(loadAdminPageData()).resolves.toEqual({
      session: { user: { id: "admin-1", name: "管理员", email: "admin@example.com", role: "admin" } },
      data: { departments: [], positions: [], profiles: [], roles: [], permissions: [] },
    });
    expect(mockedDashboard).toHaveBeenCalledWith({});
  });

  it("allows delegated non-admin users when they hold the required fine-grained permission", async () => {
    const delegatedUser = {
      id: "manager-2",
      name: "授权主管",
      email: "m2@example.com",
      role: "manager" as const,
      permissions: ["document:create", "admin:manage_org"],
    };
    mockedSession.mockResolvedValue({ user: delegatedUser });

    await expect(loadAdminPageData("admin:manage_org")).resolves.toEqual({
      session: { user: delegatedUser },
      data: { departments: [], positions: [], profiles: [], roles: [], permissions: [] },
    });
    await expect(loadAdminPageData("admin:manage_roles")).rejects.toThrow("NOT_FOUND");
  });
});
