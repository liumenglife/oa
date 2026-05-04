import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const panelPath = new URL("./approval-panel.tsx", import.meta.url);

describe("ApprovalPanel", () => {
  it("redirects failed approval actions back to the document detail with a visible error", async () => {
    const panelSource = await readFile(panelPath, "utf8");

    expect(panelSource).toContain("const result = await approveDocumentTaskAction(formData)");
    expect(panelSource).toContain("const result = await rejectDocumentTaskAction(formData)");
    expect(panelSource).toContain("/documents/${document.id}?error=${encodeURIComponent(result.error)}");
    expect(panelSource).toContain("审批处理失败");
    expect(panelSource).toContain('role="alert"');
  });
});
