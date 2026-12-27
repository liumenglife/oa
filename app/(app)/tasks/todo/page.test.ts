import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("TodoTasksPage", () => {
  it("does not expose the demo approval action from real todo navigation", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).not.toContain("/approve");
    expect(pageSource).not.toContain("进入审批");
    expect(pageSource).toContain("listTodoApprovalTasks");
    expect(pageSource).toContain("approveDocumentTaskAction");
    expect(pageSource).toContain("rejectDocumentTaskAction");
    expect(pageSource).not.toContain("visibleWorkbenchItems");
    expect(pageSource).not.toContain("demo");
  });

  it("redirects failed approval actions back to the todo page with a visible error", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("const result = await approveDocumentTaskAction(formData)");
    expect(pageSource).toContain("const result = await rejectDocumentTaskAction(formData)");
    expect(pageSource).toContain("/tasks/todo?error=${encodeURIComponent(result.error)}");
    expect(pageSource).toContain("审批处理失败");
    expect(pageSource).toContain('role="alert"');
  });
});
