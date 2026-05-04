import { describe, expect, it } from "vitest";
import { visibleWorkbenchItems, workbenchCounts } from "@/lib/workbench";

describe("workbenchCounts", () => {
  it("summarizes todo, done, mine, and drafts counts", () => {
    expect(workbenchCounts([{ status: "todo" }, { status: "draft" }])).toEqual({
      todo: 1,
      done: 0,
      mine: 0,
      drafts: 1,
    });
  });
});

describe("visibleWorkbenchItems", () => {
  it("returns no items for unauthenticated users", () => {
    expect(visibleWorkbenchItems(null)).toEqual([]);
  });

  it("does not expose manager or admin todo items to employees", () => {
    expect(visibleWorkbenchItems({ id: "demo-employee", role: "employee" }, "todo")).toEqual([]);
  });

  it("shows only manager todo items to managers", () => {
    const items = visibleWorkbenchItems({ id: "demo-manager", role: "manager" }, "todo");

    expect(items.map((item) => item.id)).toEqual(["doc-001"]);
    expect(items.every((item) => item.assigneeRole === "manager")).toBe(true);
  });

  it("shows only admin todo items to admins", () => {
    const items = visibleWorkbenchItems({ id: "demo-admin", role: "admin" }, "todo");

    expect(items.map((item) => item.id)).toEqual(["doc-002"]);
    expect(items.every((item) => item.assigneeRole === "admin")).toBe(true);
  });

  it("shows mine items only by ownerId", () => {
    expect(visibleWorkbenchItems({ id: "demo-manager", role: "manager" }, "mine").map((item) => item.id)).toEqual([
      "doc-004",
    ]);
    expect(visibleWorkbenchItems({ id: "demo-admin", role: "admin" }, "mine")).toEqual([]);
  });

  it("shows draft items only by ownerId", () => {
    expect(visibleWorkbenchItems({ id: "demo-employee", role: "employee" }, "draft").map((item) => item.id)).toEqual([
      "doc-005",
    ]);
    expect(visibleWorkbenchItems({ id: "demo-admin", role: "admin" }, "draft")).toEqual([]);
  });

  it("keeps demo role-based done visibility for assignees and owners", () => {
    expect(visibleWorkbenchItems({ id: "demo-employee", role: "employee" }, "done").map((item) => item.id)).toEqual([
      "doc-003",
    ]);
    expect(visibleWorkbenchItems({ id: "demo-manager", role: "manager" }, "done").map((item) => item.id)).toEqual([
      "doc-003",
    ]);
    expect(visibleWorkbenchItems({ id: "demo-admin", role: "admin" }, "done").map((item) => item.id)).toEqual([
      "doc-007",
    ]);
  });

  it("derives counts from visible items without including hidden demo data", () => {
    const managerItems = visibleWorkbenchItems({ id: "demo-manager", role: "manager" });

    expect(workbenchCounts(managerItems)).toEqual({ todo: 1, done: 1, mine: 1, drafts: 1 });
  });
});
