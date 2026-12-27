import { describe, expect, it } from "vitest";
import {
  evaluateConditionExpression,
  selectConditionOutgoingEdge,
} from "@/lib/bpm/condition-evaluator";
import type { BpmEvaluationContext, BpmGraphEdge } from "@/lib/bpm/types";

const baseContext: BpmEvaluationContext = {
  documentId: "doc-1",
  title: "华东区设备采购申请",
  urgency: "urgent",
  creatorId: "p-emp",
  formData: {
    amount: 15000,
    category: "hardware",
    remark: "紧急项目采购",
    emptyNote: "",
  },
  directory: {
    departments: [
      { id: "dept-rd", name: "研发部", orgType: "department", parentId: null, managerId: "p-mgr", sortOrder: 1 },
    ],
    positions: [],
    profiles: [
      { id: "p-emp", name: "员工", departmentId: "dept-rd", directManagerId: "p-mgr", roleKeys: ["employee", "buyer"], positionIds: [] },
    ],
    roles: [],
  },
};

describe("BPM 条件分支求值器", () => {
  it("支持数值、字符串、集合、空值与多条件逻辑组合", () => {
    expect(
      evaluateConditionExpression(
        {
          logic: "and",
          clauses: [
            { field: "form.amount", operator: "gte", value: 10000 },
            { field: "category", operator: "in", value: ["hardware", "software"] },
            { field: "urgency", operator: "eq", value: "urgent" },
            { field: "title", operator: "contains", value: "采购" },
            { field: "emptyNote", operator: "is_empty" },
            { field: "creator.departmentName", operator: "eq", value: "研发部" },
          ],
        },
        baseContext,
      ),
    ).toBe(true);

    expect(
      evaluateConditionExpression(
        {
          logic: "or",
          clauses: [
            { field: "amount", operator: "lt", value: 5000 },
            { field: "creator.roleKeys", operator: "contains", value: "buyer" },
          ],
        },
        baseContext,
      ),
    ).toBe(true);

    expect(
      evaluateConditionExpression(
        {
          logic: "and",
          clauses: [{ field: "amount", operator: "lt", value: 10000 }],
        },
        baseContext,
      ),
    ).toBe(false);
  });

  it("按优先级命中条件边，并在均不满足时命中默认分支", () => {
    const edges: BpmGraphEdge[] = [
      {
        id: "e-default",
        source: "cond-1",
        target: "node-fast",
        label: "小额默认",
        isDefault: true,
      },
      {
        id: "e-high",
        source: "cond-1",
        target: "node-cfo",
        label: "金额 >= 50000",
        priority: 1,
        condition: { clauses: [{ field: "amount", operator: "gte", value: 50000 }] },
      },
      {
        id: "e-mid",
        source: "cond-1",
        target: "node-fin",
        label: "金额 >= 10000",
        priority: 2,
        condition: { clauses: [{ field: "amount", operator: "gte", value: 10000 }] },
      },
    ];

    expect(selectConditionOutgoingEdge(edges, baseContext)?.id).toBe("e-mid");
    expect(
      selectConditionOutgoingEdge(edges, {
        ...baseContext,
        formData: { ...baseContext.formData, amount: 3000 },
      })?.id,
    ).toBe("e-default");
  });
});
