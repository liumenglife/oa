import { describe, expect, it } from "vitest";
import {
  actionsForCategory,
  buildAuditLogsCsv,
  filterAuditLogItemsByKeyword,
  listAuditLogs,
  resolveAuditActionMeta,
  summarizeAuditDetails,
  type AuditLogItem,
  type AuditQueryClient,
} from "@/lib/audit-queries";

function createMockAuditClient(rows: unknown[], totalCount?: number) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const builder: Record<string, unknown> = {
    select: (...args: unknown[]) => {
      calls.push({ method: "select", args });
      return builder;
    },
    eq: (...args: unknown[]) => {
      calls.push({ method: "eq", args });
      return builder;
    },
    in: (...args: unknown[]) => {
      calls.push({ method: "in", args });
      return builder;
    },
    gte: (...args: unknown[]) => {
      calls.push({ method: "gte", args });
      return builder;
    },
    lte: (...args: unknown[]) => {
      calls.push({ method: "lte", args });
      return builder;
    },
    order: (...args: unknown[]) => {
      calls.push({ method: "order", args });
      return builder;
    },
    range: (...args: unknown[]) => {
      calls.push({ method: "range", args });
      return builder;
    },
    limit: (...args: unknown[]) => {
      calls.push({ method: "limit", args });
      return builder;
    },
    then: (resolve: (val: unknown) => void) =>
      resolve({ data: rows, count: totalCount ?? rows.length, error: null }),
  };

  const client: AuditQueryClient = {
    from: () => builder,
  };
  return { client, calls };
}

describe("audit-queries", () => {
  it("resolves known and fallback audit action metadata accurately", () => {
    expect(resolveAuditActionMeta("auth.login")).toEqual({ label: "用户登录", category: "auth" });
    expect(resolveAuditActionMeta("portal.article_republished")).toEqual({
      label: "修订并重新发布",
      category: "portal",
    });
    expect(resolveAuditActionMeta("external.custom_event")).toEqual({
      label: "external.custom_event",
      category: "integration",
    });
    expect(actionsForCategory("auth")).toEqual(["auth.login", "auth.logout"]);
    expect(actionsForCategory("all")).toBeNull();
  });

  it("formats readable Chinese summaries from audit details", () => {
    expect(
      summarizeAuditDetails("external.workflow_started", {
        clientKey: "erp_sync",
        externalBizId: "PO-2026-01",
      }),
    ).toBe("应用：erp_sync · 外部单号：PO-2026-01");

    expect(summarizeAuditDetails("auth.login", { method: "password" })).toBe("方式：账号密码");
    expect(summarizeAuditDetails("auth.logout", {})).toBe("—");
  });

  it("queries paginated audit logs with category, actor and date boundaries", async () => {
    const { client, calls } = createMockAuditClient(
      [
        {
          id: "a-1",
          actor_id: "p-1",
          document_id: "d-1",
          action: "document.submitted",
          details: { title: "年度预算报告" },
          created_at: "2026-12-27T08:15:30.000Z",
          profiles: { name: "张三", email: "zhangsan@example.com" },
          documents: { title: "年度预算报告" },
        },
      ],
      30,
    );

    const res = await listAuditLogs(client, {
      category: "document",
      actorId: "p-1",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      page: 2,
      pageSize: 10,
    });

    expect(res.total).toBe(30);
    expect(res.totalPages).toBe(3);
    expect(res.page).toBe(2);
    expect(res.items[0]?.actionLabel).toBe("提交审批");
    expect(res.items[0]?.actorName).toBe("张三");
    expect(calls.some((c) => c.method === "eq" && c.args[0] === "actor_id")).toBe(true);
    expect(calls.some((c) => c.method === "in" && c.args[0] === "action")).toBe(true);
    expect(calls.some((c) => c.method === "range" && c.args[0] === 10 && c.args[1] === 19)).toBe(true);
  });

  it("filters audit logs by keyword across actor, document title and details", () => {
    const sample: AuditLogItem[] = [
      {
        id: "1",
        action: "auth.login",
        actionLabel: "用户登录",
        category: "auth",
        actorId: "p1",
        actorName: "行政管理员",
        actorEmail: "admin@example.com",
        documentId: null,
        documentTitle: "",
        details: { method: "password" },
        detailSummary: "方式：账号密码",
        createdAt: "2026-12-27 10:00:00",
      },
      {
        id: "2",
        action: "portal.article_published",
        actionLabel: "确认发布到门户",
        category: "portal",
        actorId: "p1",
        actorName: "行政管理员",
        actorEmail: "admin@example.com",
        documentId: "d1",
        documentTitle: "2027年元旦放假通知",
        details: { docNumber: "集团发〔2026〕103号" },
        detailSummary: "{}",
        createdAt: "2026-12-27 11:00:00",
      },
    ];

    expect(filterAuditLogItemsByKeyword(sample, "元旦").map((x) => x.id)).toEqual(["2"]);
    expect(filterAuditLogItemsByKeyword(sample, "103号").map((x) => x.id)).toEqual(["2"]);
    expect(filterAuditLogItemsByKeyword(sample, "登录").map((x) => x.id)).toEqual(["1"]);
  });

  it("exports UTF-8 BOM CSV and neutralizes formula injection", () => {
    const csv = buildAuditLogsCsv([
      {
        id: "1",
        action: "document.submitted",
        actionLabel: "提交审批",
        category: "document",
        actorId: "p1",
        actorName: "=CMD()",
        actorEmail: "user@example.com",
        documentId: "d1",
        documentTitle: '含逗号,与"引号"公文',
        details: { comment: "+1+1" },
        detailSummary: "意见：+1+1",
        createdAt: "2026-12-27 10:00:00",
      },
    ]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain('"含逗号,与""引号""公文"');
  });
});
