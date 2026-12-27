import { describe, expect, it } from "vitest";
import {
  buildDefaultGeneralDocumentGraph,
  completeApprovalTask,
  previewWorkflowRoute,
  returnToHistoryNode,
  startWorkflow,
} from "@/lib/bpm/engine";
import type {
  ApprovalTaskState,
  BpmEvaluationContext,
  BpmTransitionPlan,
  BpmWorkflowGraph,
  WorkflowNodeRunState,
} from "@/lib/bpm/types";

const directory = {
  departments: [
    { id: "co", name: "集团总部", orgType: "company" as const, parentId: null, managerId: "p-ceo", sortOrder: 1 },
    { id: "d1", name: "研发部", orgType: "department" as const, parentId: "co", managerId: "p-mgr", sortOrder: 1 },
  ],
  positions: [
    { id: "pos-fin", name: "财务岗", departmentId: "d1", parentPositionId: null, description: "" },
    { id: "pos-legal", name: "法务岗", departmentId: "d1", parentPositionId: null, description: "" },
  ],
  profiles: [
    { id: "p-emp", name: "员工", departmentId: "d1", directManagerId: "p-mgr", roleKeys: ["employee"], positionIds: [] },
    { id: "p-mgr", name: "部门主管", departmentId: "d1", directManagerId: "p-ceo", roleKeys: ["department_manager"], positionIds: [] },
    { id: "p-fin-1", name: "财务甲", departmentId: "d1", directManagerId: "p-ceo", roleKeys: ["finance"], positionIds: ["pos-fin"] },
    { id: "p-fin-2", name: "财务乙", departmentId: "d1", directManagerId: "p-ceo", roleKeys: ["finance"], positionIds: ["pos-fin"] },
    { id: "p-legal-1", name: "法务甲", departmentId: "d1", directManagerId: "p-ceo", roleKeys: ["legal"], positionIds: ["pos-legal"] },
    { id: "p-admin", name: "行政管理员", departmentId: "co", directManagerId: null, roleKeys: ["admin"], positionIds: [] },
    { id: "p-ceo", name: "总裁", departmentId: "co", directManagerId: null, roleKeys: ["ceo"], positionIds: [] },
  ],
  roles: [
    { id: "r1", key: "employee", name: "普通员工", description: null },
    { id: "r2", key: "department_manager", name: "部门主管", description: null },
    { id: "r3", key: "admin", name: "行政/管理员", description: null },
    { id: "r4", key: "finance", name: "财务", description: null },
    { id: "r5", key: "legal", name: "法务", description: null },
  ],
};

function makeContext(formData: Record<string, unknown> = {}): BpmEvaluationContext {
  return {
    documentId: "doc-1",
    title: "测试单据",
    urgency: "normal",
    creatorId: "p-emp",
    formData,
    directory,
  };
}

function makeIdGen() {
  let seq = 1;
  return () => `id-${seq++}`;
}

function applyPlan(
  state: { nodeRuns: WorkflowNodeRunState[]; tasks: ApprovalTaskState[] },
  plan: BpmTransitionPlan,
) {
  for (const upd of plan.updateTasks) {
    const task = state.tasks.find((t) => t.id === upd.id);
    if (task) {
      if (upd.taskStatus) task.taskStatus = upd.taskStatus;
      if ("decision" in upd) task.decision = upd.decision ?? null;
      if ("comment" in upd) task.comment = upd.comment ?? null;
    }
  }
  for (const upd of plan.updateNodeRuns) {
    const nr = state.nodeRuns.find((n) => n.id === upd.id);
    if (nr) {
      if (upd.status) nr.status = upd.status;
      if (upd.metadata) nr.metadata = upd.metadata;
    }
  }
  for (const nr of plan.insertNodeRuns) {
    state.nodeRuns.push({
      id: nr.id,
      nodeId: nr.nodeId,
      nodeType: nr.nodeType,
      nodeName: nr.nodeName,
      approvalMode: nr.approvalMode ?? null,
      status: nr.status,
      metadata: nr.metadata ?? {},
    });
  }
  for (const t of plan.insertTasks) {
    state.tasks.push({
      id: t.id,
      nodeRunId: t.nodeRunId,
      assigneeId: t.assigneeId,
      stepKey: t.stepKey,
      stepName: t.stepName,
      sequenceNo: t.sequenceNo,
      taskStatus: t.taskStatus,
      decision: null,
      comment: null,
    });
  }
}

describe("BPM 有向图核心引擎", () => {
  it("兼容默认两级串行模板并完成全链路流转", () => {
    const graph = buildDefaultGeneralDocumentGraph();
    const ctx = makeContext();
    const gen = makeIdGen();
    const state = { nodeRuns: [] as WorkflowNodeRunState[], tasks: [] as ApprovalTaskState[] };

    const startPlan = startWorkflow({ graph, context: ctx, generateId: gen });
    expect(startPlan.documentStatus).toBe("in_department_review");
    expect(startPlan.currentStep).toBe("部门主管审批");
    expect(startPlan.insertTasks).toHaveLength(1);
    expect(startPlan.insertTasks[0].assigneeId).toBe("p-mgr");
    applyPlan(state, startPlan);

    const deptPlan = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-mgr",
      taskId: startPlan.insertTasks[0].id,
      comment: "同意上报",
      generateId: gen,
    });
    expect(deptPlan.documentStatus).toBe("in_final_review");
    expect(deptPlan.currentStep).toBe("行政/管理员终审");
    expect(deptPlan.insertTasks[0].assigneeId).toBe("p-admin");
    expect(deptPlan.notifications.some((n) => n.recipientId === "p-emp" && n.title === "部门审批已通过")).toBe(true);
    applyPlan(state, deptPlan);

    const finalPlan = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-admin",
      taskId: deptPlan.insertTasks[0].id,
      comment: "同意归档",
      generateId: gen,
    });
    expect(finalPlan.instanceStatus).toBe("completed");
    expect(finalPlan.documentStatus).toBe("approved");
    expect(finalPlan.currentStep).toBe("已完成");
    expect(finalPlan.notifications.some((n) => n.recipientId === "p-emp" && n.title === "公文已通过")).toBe(true);
  });

  it("支持多人串行（serial）按序排队审批", () => {
    const graph: BpmWorkflowGraph = {
      version: 1,
      nodes: [
        { id: "start", type: "start", name: "发起", position: { x: 0, y: 0 } },
        {
          id: "n-serial",
          type: "approval",
          name: "财务串行复核",
          position: { x: 200, y: 0 },
          approvalMode: "serial",
          assigneeRule: { type: "specific_users", profileIds: ["p-fin-1", "p-fin-2"] },
        },
        { id: "end", type: "end", name: "结束", position: { x: 400, y: 0 } },
      ],
      edges: [
        { id: "e1", source: "start", target: "n-serial" },
        { id: "e2", source: "n-serial", target: "end" },
      ],
    };

    const ctx = makeContext();
    const gen = makeIdGen();
    const state = { nodeRuns: [] as WorkflowNodeRunState[], tasks: [] as ApprovalTaskState[] };

    const startPlan = startWorkflow({ graph, context: ctx, generateId: gen });
    expect(startPlan.insertTasks.map((t) => [t.assigneeId, t.taskStatus])).toEqual([
      ["p-fin-1", "pending"],
      ["p-fin-2", "waiting"],
    ]);
    applyPlan(state, startPlan);

    // 第一位审批后，仅激活第二位，不结束节点
    const step1 = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-fin-1",
      taskId: state.tasks[0].id,
      generateId: gen,
    });
    expect(step1.instanceStatus).toBe("running");
    expect(step1.updateTasks).toContainEqual({ id: state.tasks[1].id, taskStatus: "pending" });
    applyPlan(state, step1);

    // 第二位审批后，流程结束
    const step2 = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-fin-2",
      taskId: state.tasks[1].id,
      generateId: gen,
    });
    expect(step2.instanceStatus).toBe("completed");
    expect(step2.documentStatus).toBe("approved");
  });

  it("支持多人并行（parallel / 或签）：任一人通过即完成，其余待办自动取消", () => {
    const graph: BpmWorkflowGraph = {
      version: 1,
      nodes: [
        { id: "start", type: "start", name: "发起", position: { x: 0, y: 0 } },
        {
          id: "n-parallel",
          type: "approval",
          name: "财务或签",
          position: { x: 200, y: 0 },
          approvalMode: "parallel",
          assigneeRule: { type: "position", positionId: "pos-fin" },
        },
        { id: "end", type: "end", name: "结束", position: { x: 400, y: 0 } },
      ],
      edges: [
        { id: "e1", source: "start", target: "n-parallel" },
        { id: "e2", source: "n-parallel", target: "end" },
      ],
    };

    const ctx = makeContext();
    const gen = makeIdGen();
    const state = { nodeRuns: [] as WorkflowNodeRunState[], tasks: [] as ApprovalTaskState[] };

    const startPlan = startWorkflow({ graph, context: ctx, generateId: gen });
    expect(startPlan.insertTasks.every((t) => t.taskStatus === "pending")).toBe(true);
    applyPlan(state, startPlan);

    const step1 = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-fin-1",
      taskId: state.tasks[0].id,
      generateId: gen,
    });
    expect(step1.instanceStatus).toBe("completed");
    expect(step1.updateTasks).toContainEqual(
      expect.objectContaining({ id: state.tasks[1].id, taskStatus: "cancelled" }),
    );
  });

  it("支持多人会签（countersign）：需全部通过才流转下一节点", () => {
    const graph: BpmWorkflowGraph = {
      version: 1,
      nodes: [
        { id: "start", type: "start", name: "发起", position: { x: 0, y: 0 } },
        {
          id: "n-cs",
          type: "approval",
          name: "财务会签",
          position: { x: 200, y: 0 },
          approvalMode: "countersign",
          assigneeRule: { type: "position", positionId: "pos-fin" },
        },
        { id: "end", type: "end", name: "结束", position: { x: 400, y: 0 } },
      ],
      edges: [
        { id: "e1", source: "start", target: "n-cs" },
        { id: "e2", source: "n-cs", target: "end" },
      ],
    };

    const ctx = makeContext();
    const gen = makeIdGen();
    const state = { nodeRuns: [] as WorkflowNodeRunState[], tasks: [] as ApprovalTaskState[] };

    const startPlan = startWorkflow({ graph, context: ctx, generateId: gen });
    applyPlan(state, startPlan);

    const first = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-fin-1",
      taskId: state.tasks[0].id,
      generateId: gen,
    });
    expect(first.instanceStatus).toBe("running");
    expect(first.documentStatus).toBe("in_review");
    applyPlan(state, first);

    const second = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-fin-2",
      taskId: state.tasks[1].id,
      generateId: gen,
    });
    expect(second.instanceStatus).toBe("completed");
    expect(second.documentStatus).toBe("approved");
  });

  it("支持条件分支、并行分支 Split-Join 与自动抄送节点全链路", () => {
    const graph: BpmWorkflowGraph = {
      version: 1,
      nodes: [
        { id: "start", type: "start", name: "发起", position: { x: 0, y: 0 } },
        { id: "cond", type: "condition", name: "金额判断", position: { x: 150, y: 0 } },
        { id: "split", type: "parallel_split", name: "并行审核", position: { x: 300, y: 0 } },
        {
          id: "fin",
          type: "approval",
          name: "财务审批",
          position: { x: 450, y: -80 },
          approvalMode: "parallel",
          assigneeRule: { type: "specific_users", profileIds: ["p-fin-1"] },
        },
        {
          id: "legal",
          type: "approval",
          name: "法务审批",
          position: { x: 450, y: 80 },
          approvalMode: "serial",
          assigneeRule: { type: "position", positionId: "pos-legal" },
        },
        { id: "join", type: "parallel_join", name: "审核汇合", position: { x: 600, y: 0 } },
        {
          id: "cc-ceo",
          type: "cc",
          name: "抄送总裁",
          position: { x: 750, y: 0 },
          assigneeRule: { type: "specific_users", profileIds: ["p-ceo"] },
        },
        {
          id: "final",
          type: "approval",
          name: "行政归档审批",
          position: { x: 900, y: 0 },
          approvalMode: "serial",
          assigneeRule: { type: "role_line", roleKey: "admin", selectionMode: "first" },
        },
        { id: "end", type: "end", name: "结束", position: { x: 1050, y: 0 } },
      ],
      edges: [
        { id: "e1", source: "start", target: "cond" },
        {
          id: "e-cond-big",
          source: "cond",
          target: "split",
          label: "金额 >= 10000",
          condition: { clauses: [{ field: "amount", operator: "gte", value: 10000 }] },
        },
        { id: "e-cond-small", source: "cond", target: "final", label: "小额直审", isDefault: true },
        { id: "e-s-fin", source: "split", target: "fin" },
        { id: "e-s-legal", source: "split", target: "legal" },
        { id: "e-fin-j", source: "fin", target: "join" },
        { id: "e-legal-j", source: "legal", target: "join" },
        { id: "e-j-cc", source: "join", target: "cc-ceo" },
        { id: "e-cc-final", source: "cc-ceo", target: "final" },
        { id: "e-final-end", source: "final", target: "end" },
      ],
    };

    const bigCtx = makeContext({ amount: 50000 });
    const gen = makeIdGen();
    const state = { nodeRuns: [] as WorkflowNodeRunState[], tasks: [] as ApprovalTaskState[] };

    // 1. 发起高额单据 -> 命中 cond -> split 同时产生财务 + 法务两个 pending 任务
    const startPlan = startWorkflow({ graph, context: bigCtx, generateId: gen });
    expect(startPlan.documentStatus).toBe("in_review");
    expect(startPlan.insertTasks.map((t) => t.assigneeId)).toEqual(["p-fin-1", "p-legal-1"]);
    applyPlan(state, startPlan);

    // 2. 财务先通过 -> 进入 parallel_join 但需等待法务
    const finTask = state.tasks.find((t) => t.assigneeId === "p-fin-1")!;
    const finPlan = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: bigCtx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-fin-1",
      taskId: finTask.id,
      generateId: gen,
    });
    expect(finPlan.instanceStatus).toBe("running");
    expect(finPlan.insertTasks).toHaveLength(0);
    expect(finPlan.insertNodeRuns.some((nr) => nr.nodeId === "join" && nr.status === "active")).toBe(true);
    applyPlan(state, finPlan);

    // 3. 法务通过 -> parallel_join 汇合完成 -> 自动执行 cc-ceo 抄送 -> 激活行政归档审批
    const legalTask = state.tasks.find((t) => t.assigneeId === "p-legal-1")!;
    const legalPlan = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: bigCtx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-legal-1",
      taskId: legalTask.id,
      generateId: gen,
    });
    expect(legalPlan.insertCcRecipients).toHaveLength(1);
    expect(legalPlan.insertCcRecipients[0].recipientId).toBe("p-ceo");
    expect(legalPlan.insertTasks).toHaveLength(1);
    expect(legalPlan.insertTasks[0].assigneeId).toBe("p-admin");
    applyPlan(state, legalPlan);

    // 4. 行政归档通过 -> 结束
    const finalPlan = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: bigCtx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-admin",
      taskId: legalPlan.insertTasks[0].id,
      generateId: gen,
    });
    expect(finalPlan.instanceStatus).toBe("completed");
    expect(finalPlan.documentStatus).toBe("approved");

    // 5. 小额单据预览路由跳过并行分支直接到行政归档审批
    const smallPreview = previewWorkflowRoute(graph, makeContext({ amount: 2000 }));
    expect(smallPreview.map((s) => s.nodeId)).toEqual(["start", "cond", "final", "end"]);
    expect(smallPreview.find((s) => s.nodeId === "final")?.assigneeNames).toEqual(["行政管理员"]);
  });

  it("支持终审节点退回此前已完成的历史审批节点并重新激活审批", () => {
    const graph = buildDefaultGeneralDocumentGraph();
    const ctx = makeContext();
    const gen = makeIdGen();
    const state = { nodeRuns: [] as WorkflowNodeRunState[], tasks: [] as ApprovalTaskState[] };

    const startPlan = startWorkflow({ graph, context: ctx, generateId: gen });
    applyPlan(state, startPlan);

    const deptPlan = completeApprovalTask({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      tasks: state.tasks,
      actorProfileId: "p-mgr",
      taskId: startPlan.insertTasks[0].id,
      generateId: gen,
    });
    applyPlan(state, deptPlan);

    const returnPlan = returnToHistoryNode({
      instanceId: startPlan.instanceId,
      graph,
      context: ctx,
      nodeRuns: state.nodeRuns,
      actorProfileId: "p-admin",
      taskId: deptPlan.insertTasks[0].id,
      targetNodeId: "department_review",
      comment: "请部门主管重新核对预算口径",
      generateId: gen,
    });

    expect(returnPlan.documentStatus).toBe("in_department_review");
    expect(returnPlan.currentStep).toBe("部门主管审批");
    expect(returnPlan.insertTasks).toHaveLength(1);
    expect(returnPlan.insertTasks[0].assigneeId).toBe("p-mgr");
    expect(returnPlan.notifications.some((n) => n.recipientId === "p-mgr" && n.title === "退回重审待办")).toBe(true);

    // 禁止退回尚未完成或不存在的节点
    expect(() =>
      returnToHistoryNode({
        instanceId: startPlan.instanceId,
        graph,
        context: ctx,
        nodeRuns: state.nodeRuns,
        actorProfileId: "p-admin",
        taskId: deptPlan.insertTasks[0].id,
        targetNodeId: "final_review",
        comment: "非法退回",
        generateId: gen,
      }),
    ).toThrow("只能退回至此前已完成的历史审批节点或起草节点");
  });
});
