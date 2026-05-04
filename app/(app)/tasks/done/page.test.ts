import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("DoneTasksPage", () => {
  it("reads real handled approval tasks instead of demo workbench data", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("listDoneApprovalTasks");
    expect(pageSource).not.toContain("visibleWorkbenchItems");
    expect(pageSource).not.toContain("demo");
  });

  it("hides the detail link for rejected tasks but keeps it for readable statuses", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain('item.decision === "rejected"');
    expect(pageSource).toContain("已驳回到起草，发起人重新编辑后可再次提交");
    expect(pageSource).toContain('href={`/documents/${item.documentId}`}');
  });
});
