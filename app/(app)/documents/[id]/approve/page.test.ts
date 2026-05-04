import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("ApproveDocumentPage", () => {
  it("does not keep a standalone demo approval page", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("redirect(`/documents/${id}`)");
    expect(pageSource).not.toContain("getDemoDocument");
    expect(pageSource).not.toContain("演示数据");
  });
});
