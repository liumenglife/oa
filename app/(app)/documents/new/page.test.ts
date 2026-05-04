import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("NewDocumentPage", () => {
  it("passes exposed draft save errors into the document form", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("searchParams?: Promise<{ error?: string }>");
    expect(pageSource).toContain("const params = await searchParams");
    expect(pageSource).toContain("<DocumentForm error={params?.error} />");
  });
});
