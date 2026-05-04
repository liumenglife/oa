import { describe, expect, it } from "vitest";
import { nextDocumentStatus } from "@/lib/approval";

describe("nextDocumentStatus", () => {
  it("moves draft to department review on submit", () => {
    expect(nextDocumentStatus("draft", "submit")).toBe("in_department_review");
  });

  it("keeps draft status when saving a draft", () => {
    expect(nextDocumentStatus("draft", "save_draft")).toBe("draft");
  });

  it("moves department approval to final review", () => {
    expect(nextDocumentStatus("in_department_review", "approve_department")).toBe(
      "in_final_review",
    );
  });

  it("moves final approval to approved", () => {
    expect(nextDocumentStatus("in_final_review", "approve_final")).toBe("approved");
  });

  it("rejects active review documents to draft", () => {
    expect(nextDocumentStatus("in_department_review", "reject_to_draft")).toBe("draft");
    expect(nextDocumentStatus("in_final_review", "reject_to_draft")).toBe("draft");
  });

  it("withdraws review documents before the next node is handled", () => {
    expect(nextDocumentStatus("in_department_review", "withdraw")).toBe("withdrawn");
    expect(nextDocumentStatus("in_final_review", "withdraw")).toBe("withdrawn");
  });

  it("rejects illegal transitions", () => {
    expect(() => nextDocumentStatus("draft", "approve_department")).toThrow(
      "Illegal document transition: draft -> approve_department",
    );
    expect(() => nextDocumentStatus("approved", "withdraw")).toThrow(
      "Illegal document transition: approved -> withdraw",
    );
    expect(() => nextDocumentStatus("withdrawn", "submit")).toThrow(
      "Illegal document transition: withdrawn -> submit",
    );
  });
});
