import { describe, expect, it, vi } from "vitest";
import {
  getPublishedArticleDetail,
  listPublishedArticles,
  resolveRedHeaderDefaults,
} from "@/lib/portal";

describe("门户正式发文服务", () => {
  it("按置顶优先与发布时间倒序读取已发布文章列表", async () => {
    const queryObj = {
      select: vi.fn(() => queryObj),
      eq: vi.fn(() => queryObj),
      order: vi.fn(() => queryObj),
      limit: vi.fn(() => queryObj),
      then: (resolve: (v: { data: unknown; error: null }) => void) =>
        Promise.resolve(
          resolve({
            data: [
              {
                id: "art-1",
                document_id: "doc-1",
                title: "关于发布 2026 年度合规手册的通知",
                doc_number: "三一发〔2026〕001号",
                category: "red_header",
                summary: "请各部门认真学习落实。",
                cover_image_url: "",
                scope_type: "all",
                scope_department_ids: [],
                is_pinned: true,
                status: "published",
                published_by_name: "行政管理员",
                source_department_name: "流程信息化总部",
                view_count: 12,
                published_at: "2026-05-22T09:00:00Z",
              },
            ],
            error: null,
          }),
        ),
    };
    const client = { from: vi.fn(() => queryObj) };

    const list = await listPublishedArticles(client, { category: "red_header", limit: 10 });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: "art-1",
      docNumber: "三一发〔2026〕001号",
      category: "red_header",
      isPinned: true,
      viewCount: 12,
    });
    expect(queryObj.eq).toHaveBeenCalledWith("status", "published");
    expect(queryObj.eq).toHaveBeenCalledWith("category", "red_header");
  });

  it("正式发文详情页记录阅读计数、加载公开附件，且对无内部权限读者隐藏内部审批单入口", async () => {
    const articleQuery = {
      select: vi.fn(() => articleQuery),
      eq: vi.fn(() => articleQuery),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: "art-1",
          document_id: "doc-1",
          title: "红头文件正文",
          doc_number: "三一发〔2026〕002号",
          category: "red_header",
          summary: "摘要",
          body: "正文内容",
          cover_image_url: "",
          scope_type: "all",
          scope_department_ids: [],
          is_pinned: false,
          status: "published",
          published_by_name: "行政管理员",
          source_department_name: "集团总部",
          view_count: 5,
          published_at: "2026-05-22T10:00:00Z",
        },
        error: null,
      }),
    };
    const attachmentsQuery = {
      select: vi.fn(() => attachmentsQuery),
      eq: vi.fn(() => attachmentsQuery),
      order: vi.fn(() => attachmentsQuery),
      then: (resolve: (v: { data: unknown; error: null }) => void) =>
        Promise.resolve(
          resolve({
            data: [{ id: "att-1", file_name: "红头文件.pdf", content_type: "application/pdf", size_bytes: 2048 }],
            error: null,
          }),
        ),
    };
    // 普通读者查 documents 表受 RLS 拦截返回 null
    const deniedDocQuery = {
      select: vi.fn(() => deniedDocQuery),
      eq: vi.fn(() => deniedDocQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };

    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const client = {
      from: vi.fn((table: string) => {
        if (table === "published_articles") return articleQuery;
        if (table === "attachments") return attachmentsQuery;
        return deniedDocQuery;
      }),
      rpc,
    };

    const detail = await getPublishedArticleDetail(client, "art-1", "p-normal-reader");
    expect(detail?.attachments).toHaveLength(1);
    expect(detail?.canOpenInternalDocument).toBe(false);
    expect(rpc).toHaveBeenCalledWith("record_article_view", {
      actor_profile_id: "p-normal-reader",
      target_article_id: "art-1",
    });
  });

  it("自动根据组织树顶层公司与发文部门推算国标红头文件默认套红要素", () => {
    const defaults = resolveRedHeaderDefaults(
      [
        { name: "三一集团", parentId: null, orgType: "company" },
        { name: "综合管理部", parentId: "root", orgType: "department" },
      ],
      "综合管理部",
    );

    expect(defaults.headerOrgName).toBe("三一集团");
    expect(defaults.signOrgName).toBe("三一集团综合管理部");
    expect(defaults.printOrgName).toBe("三一集团综合管理部办公室");
    expect(defaults.issueDate).toMatch(/^\d{4}年\d{1,2}月\d{1,2}日$/);
  });
});
