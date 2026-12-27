import { describe, expect, it } from "vitest";
import { getDepartmentDepthChain, resolveAssignees } from "@/lib/bpm/org-resolver";
import type { OrgDirectorySnapshot } from "@/lib/bpm/types";

const directory: OrgDirectorySnapshot = {
  departments: [
    { id: "co-root", name: "三一集团", orgType: "company", parentId: null, managerId: "p-ceo", sortOrder: 1 },
    { id: "dept-l1", name: "重工事业部", orgType: "department", parentId: "co-root", managerId: "p-vp", sortOrder: 1 },
    { id: "dept-l2", name: "研发中心", orgType: "department", parentId: "dept-l1", managerId: "p-dir", sortOrder: 1 },
    { id: "dept-l3", name: "平台架构组", orgType: "department", parentId: "dept-l2", managerId: "p-lead", sortOrder: 1 },
    { id: "dept-empty", name: "无负责人部门", orgType: "department", parentId: "co-root", managerId: null, sortOrder: 2 },
  ],
  positions: [
    { id: "pos-fin-audit", name: "财务复核岗", departmentId: "dept-l1", parentPositionId: null, description: "" },
  ],
  profiles: [
    { id: "p-emp", name: "张员工", departmentId: "dept-l3", directManagerId: "p-lead", roleKeys: ["employee"], positionIds: [] },
    { id: "p-emp-no-dm", name: "李无直属", departmentId: "dept-l3", directManagerId: null, roleKeys: ["employee"], positionIds: [] },
    { id: "p-emp-orphan", name: "王空部门", departmentId: "dept-empty", directManagerId: null, roleKeys: ["employee"], positionIds: [] },
    { id: "p-lead", name: "组长", departmentId: "dept-l3", directManagerId: "p-dir", roleKeys: ["department_manager"], positionIds: [] },
    { id: "p-dir", name: "研发总监", departmentId: "dept-l2", directManagerId: "p-vp", roleKeys: ["department_manager"], positionIds: [] },
    { id: "p-vp", name: "事业部总", departmentId: "dept-l1", directManagerId: "p-ceo", roleKeys: ["department_manager"], positionIds: [] },
    { id: "p-ceo", name: "集团总裁", departmentId: "co-root", directManagerId: null, roleKeys: ["admin"], positionIds: [] },
    { id: "p-fin-1", name: "财务甲", departmentId: "dept-l1", directManagerId: "p-vp", roleKeys: ["finance_audit"], positionIds: ["pos-fin-audit"] },
    { id: "p-fin-2", name: "财务乙", departmentId: "dept-l1", directManagerId: "p-vp", roleKeys: ["finance_audit"], positionIds: ["pos-fin-audit"] },
    { id: "p-admin", name: "行政管理员", departmentId: "co-root", directManagerId: null, roleKeys: ["admin"], positionIds: [] },
  ],
  roles: [
    { id: "r-emp", key: "employee", name: "普通员工", description: null },
    { id: "r-mgr", key: "department_manager", name: "部门主管", description: null },
    { id: "r-fin", key: "finance_audit", name: "财务审核线", description: null },
    { id: "r-admin", key: "admin", name: "行政/管理员", description: null },
  ],
};

describe("BPM 组织树动态寻人引擎", () => {
  it("按根公司以下递归计算部门深度链", () => {
    const chain = getDepartmentDepthChain(directory.departments, "dept-l3");
    expect(chain.map((d) => d.id)).toEqual(["dept-l1", "dept-l2", "dept-l3"]);
  });

  it("解析直属领导并在未配置时默认回退到本部门负责人", () => {
    const direct = resolveAssignees({
      rule: { type: "direct_manager" },
      creatorId: "p-emp",
      directory,
    });
    expect(direct.assigneeIds).toEqual(["p-lead"]);

    const fallback = resolveAssignees({
      rule: { type: "direct_manager", fallbackToCurrentDepartmentLeader: true },
      creatorId: "p-emp-no-dm",
      directory,
    });
    expect(fallback.assigneeIds).toEqual(["p-lead"]);

    expect(() =>
      resolveAssignees({
        rule: { type: "direct_manager", fallbackToCurrentDepartmentLeader: false },
        creatorId: "p-emp-no-dm",
        directory,
      }),
    ).toThrow("未解析到可用处理人");
  });

  it("解析组织树第 N 级部门负责人与本部门负责人", () => {
    expect(
      resolveAssignees({
        rule: { type: "department_leader_by_depth", targetDepth: 1 },
        creatorId: "p-emp",
        directory,
      }).assigneeIds,
    ).toEqual(["p-vp"]);

    expect(
      resolveAssignees({
        rule: { type: "department_leader_by_depth", targetDepth: 2 },
        creatorId: "p-emp",
        directory,
      }).assigneeIds,
    ).toEqual(["p-dir"]);

    expect(
      resolveAssignees({
        rule: { type: "current_department_leader" },
        creatorId: "p-emp",
        directory,
      }).assigneeIds,
    ).toEqual(["p-lead"]);
  });

  it("解析逐级向上汇报链并按顺序去重", () => {
    const result = resolveAssignees({
      rule: { type: "reporting_chain", stopAtDepth: 1 },
      creatorId: "p-emp",
      directory,
    });
    expect(result.assigneeIds).toEqual(["p-lead", "p-dir", "p-vp"]);
  });

  it("解析指定岗位、业务角色线与指定固定人员", () => {
    expect(
      resolveAssignees({
        rule: { type: "position", positionId: "pos-fin-audit" },
        creatorId: "p-emp",
        directory,
      }).assigneeIds,
    ).toEqual(["p-fin-1", "p-fin-2"]);

    expect(
      resolveAssignees({
        rule: { type: "role_line", roleKey: "finance_audit", selectionMode: "all" },
        creatorId: "p-emp",
        directory,
      }).assigneeIds,
    ).toEqual(["p-fin-1", "p-fin-2"]);

    expect(
      resolveAssignees({
        rule: { type: "role_line", roleKey: "finance_audit", selectionMode: "first" },
        creatorId: "p-fin-1",
        directory,
      }).assigneeIds,
    ).toEqual(["p-fin-2"]);

    expect(
      resolveAssignees({
        rule: { type: "specific_users", profileIds: ["p-dir", "p-dir", "p-nonexistent", "p-emp"] },
        creatorId: "p-emp",
        directory,
      }).assigneeIds,
    ).toEqual(["p-dir"]);
  });

  it("支持空处理人的回退管理员与自动跳过策略", () => {
    const fallback = resolveAssignees({
      rule: { type: "current_department_leader" },
      creatorId: "p-emp-orphan",
      directory,
      emptyStrategy: "fallback_admin",
      nodeName: "部门初审",
    });
    expect(fallback.fallbackUsed).toBe(true);
    expect(fallback.assigneeIds).toEqual(["p-ceo"]);

    const skipped = resolveAssignees({
      rule: { type: "current_department_leader" },
      creatorId: "p-emp-orphan",
      directory,
      emptyStrategy: "auto_skip",
      nodeName: "部门初审",
    });
    expect(skipped.skipped).toBe(true);
    expect(skipped.assigneeIds).toEqual([]);
  });
});
