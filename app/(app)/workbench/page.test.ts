import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("WorkbenchPage notifications", () => {
  it("uses current user Supabase aggregate counts instead of local workbench demo data", async () => {
    const source = await readFile(pagePath, "utf8");

    expect(source).toContain("getCurrentUserWorkbenchSummary");
    expect(source).not.toContain("visibleWorkbenchItems");
    expect(source).not.toContain("workbenchCounts");
    expect(source).not.toContain("当前使用本地 demo 数据");
    expect(source).not.toContain("本地模拟数据");
  });

  it("uses current user database notifications instead of demo notifications", async () => {
    const source = await readFile(pagePath, "utf8");

    expect(source).toContain("listCurrentUserNotifications");
    expect(source).toContain("createSupabaseServerClient");
    expect(source).toContain("真实收到的最新站内通知");
    expect(source).not.toContain("demoNotifications");
    expect(source).not.toContain("面向当前 demo 用户");
  });

  it("renders a notification panel alert when notification loading fails", async () => {
    const source = await readFile(pagePath, "utf8");

    expect(source).toContain("try {");
    expect(source).toContain("catch (error)");
    expect(source).toContain('role="alert"');
    expect(source).toContain("通知加载失败");
  });
});
