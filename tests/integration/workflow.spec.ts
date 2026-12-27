import { describe, expect, it } from "vitest";

import { nextDocumentStatus } from "@/lib/approval";
import { visibleWorkbenchItems, workbenchCounts } from "@/lib/workbench";

describe("OA workflow integration", () => {
  it("moves a submitted document through the two-step approval flow", () => {
    const departmentReview = nextDocumentStatus("draft", "submit");
    const finalReview = nextDocumentStatus(departmentReview, "approve_department");
    const approved = nextDocumentStatus(finalReview, "approve_final");

    expect([departmentReview, finalReview, approved]).toEqual([
      "in_department_review",
      "in_final_review",
      "approved",
    ]);
  });

  it("keeps workbench counts scoped to the active demo user", () => {
    const employeeItems = visibleWorkbenchItems({ id: "demo-employee", role: "employee" });

    expect(workbenchCounts(employeeItems)).toEqual({ todo: 0, done: 1, mine: 0, drafts: 1 });
    expect(employeeItems.every((item) => item.ownerId === "demo-employee" || item.assigneeRole === "employee")).toBe(
      true,
    );
  });
});
