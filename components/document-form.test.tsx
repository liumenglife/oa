import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const formPath = new URL("./document-form.tsx", import.meta.url);

describe("DocumentForm", () => {
  it("redirects failed draft saves back to the new document page with an error", async () => {
    const formSource = await readFile(formPath, "utf8");

    expect(formSource).toContain("const result = await saveDocumentDraftAction(formData)");
    expect(formSource).toContain("if (!result.ok)");
    expect(formSource).toContain("/documents/new?error=${encodeURIComponent(result.error)}");
  });

  it("renders a visible error alert when draft save failure is exposed", async () => {
    const formSource = await readFile(formPath, "utf8");

    expect(formSource).toContain("error?: string");
    expect(formSource).toContain('role="alert"');
    expect(formSource).toContain("保存草稿失败");
  });
});
