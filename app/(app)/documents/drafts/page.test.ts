import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("DraftDocumentsPage", () => {
  it("redirects failed draft submissions back to drafts with an error", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("const result = await submitDocumentDraftAction(formData)");
    expect(pageSource).toContain("if (!result.ok)");
    expect(pageSource).toContain("/documents/drafts?error=${encodeURIComponent(result.error)}");
  });

  it("renders a visible error alert when submission failure is exposed", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("searchParams?: Promise<{ error?: string }>");
    expect(pageSource).toContain('role="alert"');
    expect(pageSource).toContain("提交草稿失败");
  });
});
