import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("PasswordInput integration", () => {
  it("provides accessible toggle button and switches between password and text", async () => {
    const source = await readFile(new URL("./password-input.tsx", import.meta.url), "utf8");

    expect(source).toContain('type={visible ? "text" : "password"}');
    expect(source).toContain('type="button"');
    expect(source).toContain('aria-label={visible ? "隐藏密码" : "显示密码"}');
    expect(source).toContain("aria-pressed={visible}");
  });

  it("replaces raw password inputs across login and user management forms", async () => {
    const [loginSource, usersSource] = await Promise.all([
      readFile(new URL("../app/(auth)/login/page.tsx", import.meta.url), "utf8"),
      readFile(new URL("./admin-users-manager.tsx", import.meta.url), "utf8"),
    ]);

    expect(loginSource).toContain("<PasswordInput");
    expect(loginSource).not.toContain('type="password"');
    expect(usersSource).toContain("<PasswordInput");
    expect(usersSource).not.toContain('type="password"');
  });
});
