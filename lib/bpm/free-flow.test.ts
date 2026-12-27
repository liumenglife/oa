import { describe, expect, it } from "vitest";
import {
  ADMIN_PUBLISH_CONFIRM_NODE_ID,
  compileFreeFlowToWorkflowGraph,
  createDefaultPublishConfig,
  extractFreeFlowFromGraph,
  FREE_FLOW_END_CC_NODE_ID,
} from "@/lib/bpm/free-flow";

describe("通用 OA 公文自由流程编译器", () => {
  it("将串行、会签、可选末尾抄送与 OA 管理员确认发布编译为标准 BPM 有向图", () => {
    const graph = compileFreeFlowToWorkflowGraph({
      steps: [
        { id: "s1", name: "部门初审", approvalMode: "serial", assigneeIds: ["p-mgr"] },
        { id: "s2", name: "财务与法务会签", approvalMode: "countersign", assigneeIds: ["p-fin", "p-legal"] },
      ],
      enableCc: true,
      ccRecipientIds: ["p-cc-1", "p-cc-2"],
      publishConfig: {
        shouldPublish: true,
        category: "red_header",
        scopeType: "departments",
        scopeDepartmentIds: ["dept-1"],
      },
    });

    expect(graph.nodes.map((n) => n.id)).toEqual([
      "start",
      "s1",
      "s2",
      ADMIN_PUBLISH_CONFIRM_NODE_ID,
      FREE_FLOW_END_CC_NODE_ID,
      "end",
    ]);

    const publishNode = graph.nodes.find((n) => n.id === ADMIN_PUBLISH_CONFIRM_NODE_ID)!;
    expect(publishNode.type).toBe("approval");
    expect(publishNode.assigneeRule).toEqual({
      type: "role_line",
      roleKey: "admin",
      selectionMode: "all",
    });

    const ccNode = graph.nodes.find((n) => n.id === FREE_FLOW_END_CC_NODE_ID)!;
    expect(ccNode.type).toBe("cc");
    expect(ccNode.assigneeRule).toEqual({
      type: "specific_users",
      profileIds: ["p-cc-1", "p-cc-2"],
    });

    // 支持完整反解析供草稿重编
    const restored = extractFreeFlowFromGraph(graph, {
      shouldPublish: true,
      category: "red_header",
      scopeType: "departments",
      scopeDepartmentIds: ["dept-1"],
    });
    expect(restored.steps).toHaveLength(2);
    expect(restored.steps[1].approvalMode).toBe("countersign");
    expect(restored.enableCc).toBe(true);
    expect(restored.ccRecipientIds).toEqual(["p-cc-1", "p-cc-2"]);
    expect(restored.publishConfig.shouldPublish).toBe(true);
  });

  it("不勾选抄送与发布时，仅生成起草人配置的审批节点并在结束后归档", () => {
    const graph = compileFreeFlowToWorkflowGraph({
      steps: [{ id: "s1", name: "并行审核", approvalMode: "parallel", assigneeIds: ["p-a", "p-b"] }],
      enableCc: false,
      ccRecipientIds: ["p-ignored"],
      publishConfig: createDefaultPublishConfig(),
    });

    expect(graph.nodes.map((n) => n.id)).toEqual(["start", "s1", "end"]);
  });

  it("未配置任何节点且未勾选发布时拦截报错", () => {
    expect(() =>
      compileFreeFlowToWorkflowGraph({
        steps: [],
        enableCc: false,
        ccRecipientIds: [],
        publishConfig: createDefaultPublishConfig(),
      }),
    ).toThrow("请至少配置一个审批节点");
  });
});
