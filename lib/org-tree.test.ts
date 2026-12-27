import { describe, expect, it } from "vitest";
import { buildOrgTree, collectDescendantIds, flattenOrgTree } from "@/lib/org-tree";

describe("org-tree helpers", () => {
  it("builds arbitrary-depth org trees with dynamic depth and full path labels", () => {
    const roots = buildOrgTree([
      { id: "team-fe", name: "前端小组", orgType: "department", parentId: "dept-rd", managerId: "u3", sortOrder: 2 },
      { id: "root-co", name: "集团总部", orgType: "company", parentId: null, managerId: "u1", sortOrder: 0 },
      { id: "dept-rd", name: "研发中心", orgType: "department", parentId: "root-co", managerId: "u2", sortOrder: 1 },
      { id: "team-be", name: "后端小组", orgType: "department", parentId: "dept-rd", managerId: "u4", sortOrder: 1 },
    ]);

    expect(roots).toHaveLength(1);
    expect(roots[0]).toMatchObject({
      id: "root-co",
      orgType: "company",
      depth: 0,
      pathLabel: "集团总部",
    });

    const flat = flattenOrgTree(roots);
    expect(flat.map((item) => ({ id: item.id, depth: item.depth, pathLabel: item.pathLabel }))).toEqual([
      { id: "root-co", depth: 0, pathLabel: "集团总部" },
      { id: "dept-rd", depth: 1, pathLabel: "集团总部 / 研发中心" },
      { id: "team-be", depth: 2, pathLabel: "集团总部 / 研发中心 / 后端小组" },
      { id: "team-fe", depth: 2, pathLabel: "集团总部 / 研发中心 / 前端小组" },
    ]);
  });

  it("collects all descendant ids to prevent cyclic parent reassignment", () => {
    const departments = [
      { id: "co", parentId: null },
      { id: "d1", parentId: "co" },
      { id: "d2", parentId: "d1" },
      { id: "d3", parentId: "d2" },
      { id: "other", parentId: "co" },
    ];

    const descendants = collectDescendantIds(departments, "d1");
    expect([...descendants].sort()).toEqual(["d2", "d3"]);
    expect(descendants.has("co")).toBe(false);
    expect(descendants.has("other")).toBe(false);
  });
});
