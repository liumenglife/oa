import { describe, expect, it, vi } from "vitest";

import { getDocumentDetail, listDoneApprovalTasks, listDraftDocuments, listMyDocuments, listTodoApprovalTasks } from "@/lib/document-queries";

type Row = Record<string, unknown>;

function tableQuery(rows: Row[]) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    order: vi.fn(() => query),
    then: (resolve: (value: { data: Row[]; error: null }) => void) => Promise.resolve(resolve({ data: rows, error: null })),
  };
  return query;
}

describe("document queries", () => {
  it("filters drafts by current creator and editable statuses", async () => {
    const documents = tableQuery([]);
    const client = { from: vi.fn(() => documents) };

    await expect(listDraftDocuments(client, "profile-1")).resolves.toEqual([]);

    expect(client.from).toHaveBeenCalledWith("documents");
    expect(documents.eq).toHaveBeenCalledWith("creator_id", "profile-1");
    expect(documents.in).toHaveBeenCalledWith("status", ["draft", "withdrawn"]);
  });

  it("maps current user's real document rows for my documents", async () => {
    const documents = tableQuery([
      {
        id: "doc-1",
        title: "标题",
        body: "正文",
        urgency: "normal",
        status: "in_department_review",
        current_step: "部门主管审批",
        updated_at: "2026-05-04T08:00:00+00:00",
        creator_id: "profile-1",
        profiles: { name: "员工" },
      },
    ]);
    const client = { from: vi.fn(() => documents) };

    await expect(listMyDocuments(client, "profile-1")).resolves.toEqual([
      {
        id: "doc-1",
        title: "标题",
        body: "正文",
        urgency: "normal",
        status: "in_department_review",
        creatorName: "员工",
        currentStep: "部门主管审批",
        updatedAt: "2026-05-04 08:00",
        canSubmit: false,
        canWithdraw: true,
      },
    ]);
  });

  it("lists current user's real pending approval tasks", async () => {
    const tasks = tableQuery([
      {
        id: "task-1",
        document_id: "doc-1",
        step_key: "department_review",
        task_status: "pending",
        created_at: "2026-05-04T08:00:00+00:00",
        documents: {
          id: "doc-1",
          title: "标题",
          urgency: "urgent",
          status: "in_department_review",
          current_step: "部门主管审批",
          profiles: { name: "员工" },
        },
      },
    ]);
    const client = { from: vi.fn(() => tasks) };

    await expect(listTodoApprovalTasks(client, "profile-manager")).resolves.toEqual([
      {
        id: "task-1",
        documentId: "doc-1",
        title: "标题",
        urgency: "urgent",
        status: "in_department_review",
        stepKey: "department_review",
        currentStep: "部门主管审批",
        creatorName: "员工",
        handledAt: "2026-05-04 08:00",
        decision: "pending",
      },
    ]);

    expect(client.from).toHaveBeenCalledWith("approval_tasks");
    expect(tasks.select).toHaveBeenCalledWith(
      "id,document_id,step_key,task_status,created_at,documents!approval_tasks_document_id_fkey(id,title,urgency,status,current_step,profiles(name))",
    );
    expect(tasks.eq).toHaveBeenCalledWith("assignee_id", "profile-manager");
    expect(tasks.eq).toHaveBeenCalledWith("task_status", "pending");
  });

  it("lists current user's real handled approval tasks", async () => {
    const tasks = tableQuery([
      {
        id: "task-1",
        document_id: "doc-1",
        step_key: "final_review",
        task_status: "approved",
        decision: "approved",
        acted_at: "2026-05-04T09:00:00+00:00",
        documents: {
          id: "doc-1",
          title: "标题",
          urgency: "normal",
          status: "approved",
          current_step: "已完成",
          profiles: { name: "员工" },
        },
      },
    ]);
    const client = { from: vi.fn(() => tasks) };

    await expect(listDoneApprovalTasks(client, "profile-admin")).resolves.toEqual([
      {
        id: "task-1",
        documentId: "doc-1",
        title: "标题",
        urgency: "normal",
        status: "approved",
        stepKey: "final_review",
        currentStep: "已完成",
        creatorName: "员工",
        handledAt: "2026-05-04 09:00",
        decision: "approved",
      },
    ]);

    expect(tasks.eq).toHaveBeenCalledWith("assignee_id", "profile-admin");
    expect(tasks.select).toHaveBeenCalledWith(
      "id,document_id,step_key,task_status,decision,acted_at,documents!approval_tasks_document_id_fkey(id,title,urgency,status,current_step,profiles(name))",
    );
    expect(tasks.in).toHaveBeenCalledWith("task_status", ["approved", "rejected", "returned", "transferred"]);
  });

  it("denies submit and withdraw flags when a non-creator views a draft or rejected document", async () => {
    const docRow = {
      id: "doc-1",
      title: "被驳回的请示",
      body: "正文",
      urgency: "urgent",
      status: "draft",
      current_step: "起草中",
      current_task_id: null,
      updated_at: "2026-05-04T09:00:00+00:00",
      creator_id: "profile-employee",
      profiles: { name: "普通员工" },
    };
    const taskRows = [
      {
        id: "task-1",
        assignee_id: "profile-manager",
        step_key: "department_review",
        task_status: "rejected",
        decision: "rejected",
        comment: "请补充预算说明",
        acted_at: "2026-05-04T09:00:00+00:00",
        profiles: { name: "部门主管" },
      },
    ];
    const docQuery = {
      select: vi.fn(() => docQuery),
      eq: vi.fn(() => docQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: docRow, error: null }),
    };
    const attachmentsQuery = tableQuery([]);
    const tasksQuery = tableQuery(taskRows);
    const client = {
      from: vi.fn((table: string) => {
        if (table === "documents") return docQuery;
        if (table === "attachments") return attachmentsQuery;
        return tasksQuery;
      }),
    };

    const managerView = await getDocumentDetail(client, "doc-1", "profile-manager");
    expect(managerView?.canSubmit).toBe(false);
    expect(managerView?.canWithdraw).toBe(false);
    expect(managerView?.history).toEqual([
      {
        id: "task-1",
        actor: "部门主管",
        action: "rejected",
        comment: "请补充预算说明",
        actedAt: "2026-05-04 09:00",
      },
    ]);

    const creatorView = await getDocumentDetail(client, "doc-1", "profile-employee");
    expect(creatorView?.canSubmit).toBe(true);
    expect(creatorView?.canWithdraw).toBe(false);
  });
});
