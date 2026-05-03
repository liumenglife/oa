import { describe, expect, it } from "vitest";
import { workbenchCounts } from "@/lib/workbench";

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
