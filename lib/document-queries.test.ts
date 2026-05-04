import { describe, expect, it, vi } from "vitest";

import { listDraftDocuments, listMyDocuments } from "@/lib/document-queries";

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
});
