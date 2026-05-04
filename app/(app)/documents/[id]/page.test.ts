import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("DocumentDetailPage", () => {
  it("does not expose the demo approval entry from real document details", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).not.toContain("进入审批");
    expect(pageSource).not.toContain("/approve");
  });
});
