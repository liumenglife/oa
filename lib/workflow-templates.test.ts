import { describe, expect, it } from "vitest";
import {
  autoLayoutWorkflowGraph,
  createStarterWorkflowGraph,
  normalizeTemplateFields,
  validateWorkflowTemplatePayload,
} from "@/lib/workflow-templates";

describe("workflow templates helpers", () => {
  it("normalizes custom template fields and omits built-in general_document fields", () => {
    const generalFields = normalizeTemplateFields(
      [
        { key: "title", label: "标题", type: "text", required: true },
        { key: "body", label: "正文", type: "richtext", required: true },
        { key: "amount", label: "预算金额", type: "number", required: true },
      ],
      "general_document",
    );
    expect(generalFields).toEqual([
      { key: "amount", label: "预算金额", type: "number", required: true },
    ]);

    const purchaseFields = normalizeTemplateFields(
      [
        { key: "category", label: "类别", type: "select", required: true, options: ["办公用品", "IT设备"] },
      ],
      "purchase_request",
    );
    expect(purchaseFields).toEqual([
      { key: "category", label: "类别", type: "select", required: true, options: ["办公用品", "IT设备"] },
    ]);
  });

  it("validates template key, duplicate field keys and workflow graph integrity", () => {
    const starter = createStarterWorkflowGraph();

    expect(
      validateWorkflowTemplatePayload({
        key: "purchase_v2",
        name: "采购审批",
        fields: [{ key: "amount", label: "金额", type: "number", required: true }],
        graph: starter,
      }),
    ).toEqual({ ok: true });

    expect(
      validateWorkflowTemplatePayload({
        key: "INVALID-KEY",
        name: "非法标识",
        fields: [],
        graph: starter,
      }),
    ).toMatchObject({ ok: false });

    expect(
      validateWorkflowTemplatePayload({
        key: "dup_fields",
        name: "重复字段",
        fields: [
          { key: "amount", label: "金额1", type: "number" },
          { key: "amount", label: "金额2", type: "number" },
        ],
        graph: starter,
      }),
    ).toMatchObject({ ok: false });
  });

  it("lays out workflow graph nodes from left to right along topological levels", () => {
    const graph = createStarterWorkflowGraph();
    const laidOut = autoLayoutWorkflowGraph({
      ...graph,
      nodes: graph.nodes.map((n) => ({ ...n, position: { x: 0, y: 0 } })),
    });

    const start = laidOut.nodes.find((n) => n.id === "start")!;
    const approval = laidOut.nodes.find((n) => n.id === "approval_1")!;
    const end = laidOut.nodes.find((n) => n.id === "end")!;

    expect(start.position.x).toBeLessThan(approval.position.x);
    expect(approval.position.x).toBeLessThan(end.position.x);
  });
});
