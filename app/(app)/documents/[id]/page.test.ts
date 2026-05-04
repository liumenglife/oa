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

    expect(pageSource).toContain("searchParams?: Promise<{ error?: string }>");
    expect(pageSource).toContain("const params = await searchParams");
    expect(pageSource).toContain("<ApprovalPanel document={document} error={params?.error} />");
  });

  it("renders attachment upload controls and download actions on the detail page", async () => {
    const pageSource = await readFile(pagePath, "utf8");

    expect(pageSource).toContain("uploadDocumentAttachmentAction");
    expect(pageSource).toContain("createAttachmentDownloadUrlAction");
    expect(pageSource).toContain("uploadAttachmentFormAction");
    expect(pageSource).toContain("downloadAttachmentFormAction");
    expect(pageSource).toContain("redirect(result.url)");
    expect(pageSource).toContain('type="file"');
    expect(pageSource).toContain("下载附件");
  });
});
