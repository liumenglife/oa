import { describe, expect, it, vi } from "vitest";
import { buildDefaultGeneralDocumentGraph } from "@/lib/bpm/engine";
import { approveBpmTask } from "@/lib/bpm/runtime";

describe("BPM 事务运行时并发重试与向后兼容", () => {
  it("存量无 node_run_id 的审批任务自动回退旧审批 RPC", async () => {
    const queryObj = {
      select: vi.fn(() => queryObj),
      eq: vi.fn(() => queryObj),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "task-legacy", document_id: "doc-legacy", node_run_id: null },
        error: null,
      }),
    };
    const client = {
      from: vi.fn(() => queryObj),
      rpc: vi.fn(),
    };

    const result = await approveBpmTask(client, "p-mgr", "task-legacy", "同意");
    expect(result).toEqual({ fallbackLegacy: true });
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("并发审批遇到 BPM_CONFLICT_RETRY 时自动重读最新状态并重试成功", async () => {
    const graph = buildDefaultGeneralDocumentGraph();
    let advanceCalls = 0;

    const makeTable = (table: string) => {
      const q = {
        select: vi.fn(() => q),
        eq: vi.fn(() => q),
        order: vi.fn(() => q),
        maybeSingle: vi.fn(async () => {
          if (table === "approval_tasks") {
            return { data: { id: "t-1", document_id: "doc-1", node_run_id: "nr-1" }, error: null };
          }
          if (table === "documents") {
            return {
              data: {
                id: "doc-1",
                title: "并发测试公文",
                urgency: "normal",
                status: "in_department_review",
                creator_id: "p-emp",
                form_data: {},
                active_instance_id: "inst-1",
              },
              error: null,
            };
          }
          if (table === "workflow_instances") {
            return { data: { id: "inst-1", graph_snapshot: graph, status: "running" }, error: null };
          }
          return { data: null, error: null };
        }),
        then: (resolve: (v: { data: unknown; error: null }) => void) => {
          if (table === "workflow_node_runs") {
            return Promise.resolve(
              resolve({
                data: [
                  {
                    id: "nr-1",
                    node_id: "department_review",
                    node_type: "approval",
                    node_name: "部门主管审批",
                    approval_mode: "serial",
                    status: "active",
                    metadata: {},
                  },
                ],
                error: null,
              }),
            );
          }
          if (table === "approval_tasks") {
            return Promise.resolve(
              resolve({
                data: [
                  {
                    id: "t-1",
                    node_run_id: "nr-1",
                    assignee_id: "p-mgr",
                    step_key: "department_review",
                    step_name: "部门主管审批",
                    sequence_no: 1,
                    task_status: "pending",
                    decision: null,
                    comment: null,
                  },
                ],
                error: null,
              }),
            );
          }
          return Promise.resolve(resolve({ data: [], error: null }));
        },
      };
      return q;
    };

    const client = {
      from: vi.fn((table: string) => makeTable(table)),
      rpc: vi.fn(async (fn: string) => {
        if (fn === "get_org_directory") {
          return {
            data: {
              departments: [{ id: "d1", name: "综合部", orgType: "department", parentId: null, managerId: "p-mgr", sortOrder: 1 }],
              positions: [],
              profiles: [
                { id: "p-emp", name: "员工", departmentId: "d1", directManagerId: "p-mgr", roleKeys: ["employee"], positionIds: [] },
                { id: "p-mgr", name: "主管", departmentId: "d1", directManagerId: null, roleKeys: ["department_manager"], positionIds: [] },
                { id: "p-admin", name: "管理员", departmentId: "d1", directManagerId: null, roleKeys: ["admin"], positionIds: [] },
              ],
              roles: [],
            },
            error: null,
          };
        }
        if (fn === "bpm_advance_task") {
          advanceCalls += 1;
          if (advanceCalls === 1) {
            return { data: null, error: { message: "BPM_CONFLICT_RETRY" } };
          }
          return { data: [{ saved_document_id: "doc-1" }], error: null };
        }
        return { data: null, error: null };
      }),
    };

    const res = await approveBpmTask(client, "p-mgr", "t-1", "同意");
    expect(res).toEqual({ ok: true, documentId: "doc-1" });
    expect(advanceCalls).toBe(2);
  });
});
