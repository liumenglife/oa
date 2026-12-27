import { describe, expect, it } from "vitest";
import {
  collectTemplateOptions,
  filterCcDocumentsByCriteria,
  filterDocumentsByCriteria,
  filterPortalArticlesByCriteria,
  filterTasksByCriteria,
} from "@/lib/list-filters";
import type { CcDocumentItem } from "@/lib/cc-remind";
import type { ApprovalTaskListItem, DocumentListItem } from "@/lib/document-queries";
import type { PublishedArticleSummary } from "@/lib/portal";

const docs: DocumentListItem[] = [
  {
    id: "d1",
    title: "2027年采购预算审批",
    body: "",
    urgency: "urgent",
    status: "in_review",
    creatorName: "普通员工",
    currentStep: "财务会签",
    updatedAt: "2026-12-20 10:00",
    canSubmit: false,
    canWithdraw: true,
  },
  {
    id: "d2",
    title: "元旦放假通知请示",
    body: "",
    urgency: "normal",
    status: "approved",
    creatorName: "普通员工",
    currentStep: "已完成",
    updatedAt: "2026-12-26 15:00",
    canSubmit: false,
    canWithdraw: false,
  },
];

const tplMap = {
  d1: { key: "purchase_request", name: "采购申请审批" },
  d2: { key: "general_document", name: "通用 OA 公文" },
};

describe("list-filters", () => {
  it("filters documents by keyword, status, urgency, template and date range", () => {
    expect(
      filterDocumentsByCriteria(docs, { keyword: "采购", urgency: "urgent" }, tplMap).map((d) => d.id),
    ).toEqual(["d1"]);

    expect(
      filterDocumentsByCriteria(docs, { templateKey: "general_document", status: "approved" }, tplMap).map(
        (d) => d.id,
      ),
    ).toEqual(["d2"]);

    expect(
      filterDocumentsByCriteria(docs, { dateFrom: "2026-12-25", dateTo: "2026-12-31" }, tplMap).map(
        (d) => d.id,
      ),
    ).toEqual(["d2"]);

    expect(collectTemplateOptions(tplMap)).toEqual([
      { key: "purchase_request", name: "采购申请审批" },
      { key: "general_document", name: "通用 OA 公文" },
    ]);
  });

  it("filters approval tasks by decision, urgency, keyword and template", () => {
    const tasks: ApprovalTaskListItem[] = [
      {
        id: "t1",
        documentId: "d1",
        title: "2027年采购预算审批",
        urgency: "urgent",
        status: "in_review",
        stepKey: "finance",
        currentStep: "财务会签",
        creatorName: "张三",
        handledAt: "2026-12-21 09:00",
        decision: "approved",
      },
      {
        id: "t2",
        documentId: "d2",
        title: "元旦放假通知请示",
        urgency: "normal",
        status: "draft",
        stepKey: "dept",
        currentStep: "起草中",
        creatorName: "李四",
        handledAt: "2026-12-22 09:00",
        decision: "rejected",
      },
    ];

    expect(filterTasksByCriteria(tasks, { decision: "rejected", keyword: "李四" }, tplMap).map((t) => t.id)).toEqual([
      "t2",
    ]);
    expect(filterTasksByCriteria(tasks, { templateKey: "purchase_request" }, tplMap).map((t) => t.id)).toEqual([
      "t1",
    ]);
  });

  it("filters CC documents by read state, source and keyword", () => {
    const ccItems: CcDocumentItem[] = [
      {
        id: "c1",
        documentId: "d1",
        title: "2027年采购预算审批",
        urgency: "urgent",
        status: "in_review",
        currentStep: "财务会签",
        creatorName: "张三",
        source: "workflow",
        read: false,
        createdAt: "2026-12-21 10:00",
      },
      {
        id: "c2",
        documentId: "d2",
        title: "元旦放假通知请示",
        urgency: "normal",
        status: "approved",
        currentStep: "已完成",
        creatorName: "李四",
        source: "manual",
        read: true,
        createdAt: "2026-12-26 10:00",
      },
    ];

    expect(filterCcDocumentsByCriteria(ccItems, { readState: "unread", source: "workflow" }).map((c) => c.id)).toEqual([
      "c1",
    ]);
    expect(filterCcDocumentsByCriteria(ccItems, { readState: "read", keyword: "元旦" }).map((c) => c.id)).toEqual([
      "c2",
    ]);
  });

  it("filters portal articles by keyword, category and publish status", () => {
    const articles: PublishedArticleSummary[] = [
      {
        id: "a1",
        documentId: "d2",
        title: "关于2027年元旦放假的通知",
        docNumber: "集团发〔2026〕103号",
        category: "red_header",
        summary: "放假三天",
        coverImageUrl: "",
        scopeType: "all",
        scopeDepartmentIds: [],
        isPinned: true,
        status: "published",
        publishedByName: "行政管理员",
        sourceDepartmentName: "综合管理部",
        headerOrgName: "三一集团",
        recipientOrg: "各事业部",
        signOrgName: "董办",
        issueDate: "2026年12月27日",
        printOrgName: "三一集团办公室",
        viewCount: 12,
        publishedAt: "2026-12-27 10:00",
      },
      {
        id: "a2",
        documentId: null,
        title: "信息安全培训新闻",
        docNumber: "",
        category: "news",
        summary: "全员培训",
        coverImageUrl: "",
        scopeType: "all",
        scopeDepartmentIds: [],
        isPinned: false,
        status: "unpublished",
        publishedByName: "行政管理员",
        sourceDepartmentName: "流程信息化总部",
        headerOrgName: "三一集团",
        recipientOrg: "",
        signOrgName: "流程信息化总部",
        issueDate: "2026年12月20日",
        printOrgName: "流程信息化总部办公室",
        viewCount: 3,
        publishedAt: "2026-12-20 10:00",
      },
    ];

    expect(filterPortalArticlesByCriteria(articles, { keyword: "103号", category: "red_header" }).map((a) => a.id)).toEqual([
      "a1",
    ]);
    expect(filterPortalArticlesByCriteria(articles, { status: "unpublished" }).map((a) => a.id)).toEqual(["a2"]);
  });
});
