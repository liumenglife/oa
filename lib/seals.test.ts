import { describe, expect, it } from "vitest";
import {
  buildBatchDepartmentSealDrafts,
  canSubjectUseSeal,
  computeCircularSealTopChars,
  normalizeSealColor,
  normalizeSealSizeMm,
  normalizeSealSnapshot,
} from "@/lib/seals";

describe("seals core helpers", () => {
  it("computes symmetric arc character placements for circular seals", () => {
    const { chars, fontSize } = computeCircularSealTopChars("三一集团");
    expect(chars).toHaveLength(4);
    expect(fontSize).toBeGreaterThanOrEqual(19);
    // 第一个字符与最后一个字符应对称分布在顶轴左右
    expect(chars[0]!.angleDeg).toBeCloseTo(-chars[3]!.angleDeg, 1);
    expect(chars[0]!.y).toBeCloseTo(chars[3]!.y, 1);

    const longSeal = computeCircularSealTopChars("三一重工股份有限公司流程信息化总部");
    expect(longSeal.chars).toHaveLength(17);
    expect(longSeal.fontSize).toBeLessThanOrEqual(15);
  });

  it("derives batch department seal drafts and skips already-created departments", () => {
    const drafts = buildBatchDepartmentSealDrafts(
      [
        { id: "c1", name: "三一集团", parentId: null, orgType: "company" },
        { id: "d1", name: "综合管理部", parentId: "c1", orgType: "department" },
        { id: "d2", name: "流程信息化总部", parentId: "c1", orgType: "department" },
      ],
      [{ departmentId: "d1", name: "三一集团综合管理部章" }],
    );

    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({
      departmentId: "c1",
      name: "三一集团公章",
      topText: "三一集团",
      centerText: "",
      bottomCode: "OA-SEAL-0002",
    });
    expect(drafts[1]).toMatchObject({
      departmentId: "d2",
      name: "三一集团流程信息化总部章",
      topText: "三一集团",
      centerText: "流程信息化总部",
      bottomCode: "OA-SEAL-0003",
    });
  });

  it("enforces active status, admin fallback, permission and explicit profile allowlist", () => {
    const activeGeneralSeal = { isActive: true, authorizedProfileIds: [] };
    const activeScopedSeal = { isActive: true, authorizedProfileIds: ["p-mgr"] };
    const disabledSeal = { isActive: false, authorizedProfileIds: ["p-mgr"] };

    expect(canSubjectUseSeal(disabledSeal, { id: "p-admin", role: "admin" })).toBe(false);
    expect(canSubjectUseSeal(activeScopedSeal, { id: "p-admin", role: "admin" })).toBe(true);
    expect(
      canSubjectUseSeal(activeGeneralSeal, {
        id: "p-emp",
        role: "employee",
        permissions: ["document:create"],
      }),
    ).toBe(false);
    expect(
      canSubjectUseSeal(activeGeneralSeal, {
        id: "p-mgr",
        role: "manager",
        permissions: ["document:create", "seal:apply"],
      }),
    ).toBe(true);
    expect(
      canSubjectUseSeal(activeScopedSeal, {
        id: "p-mgr",
        role: "manager",
        permissions: ["document:create"],
      }),
    ).toBe(true);
    expect(
      canSubjectUseSeal(activeScopedSeal, {
        id: "p-other",
        role: "manager",
        permissions: ["seal:apply"],
      }),
    ).toBe(false);
  });

  it("normalizes seal color, size and JSON snapshot safely", () => {
    expect(normalizeSealColor("#b91c1c")).toBe("#b91c1c");
    expect(normalizeSealColor("red")).toBe("#d91c1c");
    expect(normalizeSealSizeMm(10)).toBe(20);
    expect(normalizeSealSizeMm(80)).toBe(60);

    const snapshot = normalizeSealSnapshot({
      id: "s1",
      name: "三一集团公章",
      sealType: "official",
      topText: "三一集团",
      centerText: "",
      bottomCode: "OA-SEAL-0001",
      color: "#d91c1c",
      sizeMm: 42,
    });
    expect(snapshot?.topText).toBe("三一集团");
    expect(normalizeSealSnapshot(null)).toBeNull();
  });
});
