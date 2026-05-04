import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("TodoTasksPage", () => {
  it("does not expose the demo approval action from real todo navigation", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).not.toContain("/approve");
    expect(pageSource).not.toContain("进入审批");
    expect(pageSource).toContain("审批动作将在 Task 10 接入真实流程");
  });
});
