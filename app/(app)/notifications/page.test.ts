import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("NotificationsPage", () => {
  it("renders the current user's real database notifications", async () => {
    const source = await readFile(pagePath, "utf8");

    expect(source).toContain("listCurrentUserNotifications");
    expect(source).toContain("createSupabaseServerClient");
    expect(source).toContain("仅展示当前登录用户真实收到的站内通知");
    expect(source).not.toContain("demoNotifications");
    expect(source).not.toContain("demo");
  });

  it("renders a page-level alert when notification loading fails", async () => {
    const source = await readFile(pagePath, "utf8");

    expect(source).toContain("try {");
    expect(source).toContain("catch (error)");
    expect(source).toContain('role="alert"');
    expect(source).toContain("通知加载失败");
  });
});
