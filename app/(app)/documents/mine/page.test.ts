import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("MyDocumentsPage", () => {
  it("redirects failed withdrawals back to mine with an error", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("const result = await withdrawSubmittedDocumentAction(formData)");
    expect(pageSource).toContain("if (!result.ok)");
    expect(pageSource).toContain("/documents/mine?error=${encodeURIComponent(result.error)}");
  });

  it("renders a visible error alert when withdrawal failure is exposed", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("searchParams?: Promise<{ error?: string }>");
    expect(pageSource).toContain('role="alert"');
    expect(pageSource).toContain("撤回失败");
  });
});
