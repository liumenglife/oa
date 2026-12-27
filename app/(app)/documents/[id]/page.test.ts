import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const pagePath = new URL("./page.tsx", import.meta.url);

describe("DocumentDetailPage", () => {
  it("does not expose the demo approval entry from real document details", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).not.toContain("进入审批");
    expect(pageSource).not.toContain("/approve");
    expect(pageSource).toContain("ApprovalPanel");
    expect(pageSource).toContain("profileId");
  });

  it("passes action failure errors from search params into the approval panel", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("searchParams?: Promise<{ error?: string");
    expect(pageSource).toContain("const params = await searchParams");
    expect(pageSource).toContain("<ApprovalPanel document={document} error={params?.error} />");
  });

  it("renders attachment manager on the detail page", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("AttachmentManager");
    expect(pageSource).toContain("initialAttachments={document.attachments}");
  });

  it("allows editing draft content and withdrawing from the detail page", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("saveDocumentDraftAction");
    expect(pageSource).toContain("withdrawSubmittedDocumentAction");
    expect(pageSource).toContain("编辑公文内容");
  });
});
