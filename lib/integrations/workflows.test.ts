import { describe, expect, it, vi } from "vitest";
import type { OrgDirectorySnapshot } from "@/lib/bpm/types";
import { authenticateExternalApiRequest } from "@/lib/integrations/auth";
import { hashApiKey } from "@/lib/integrations/crypto";
import type { ExternalApiClientRecord } from "@/lib/integrations/types";
import {
  buildIdempotencyRequestFingerprint,
  createAndStartExternalWorkflow,
} from "@/lib/integrations/workflows";

const directory: OrgDirectorySnapshot = {
  departments: [
    { id: "d-root", name: "三一集团", parentId: null, managerId: "p-admin", orgType: "company", sortOrder: 0 },
    { id: "d-eng", name: "研发中心", parentId: "d-root", managerId: "p-mgr", orgType: "department", sortOrder: 1 },
  ],
  positions: [],
  profiles: [
    { id: "p-emp", name: "普通员工", email: "employee@example.com", departmentId: "d-eng", directManagerId: "p-mgr", roleKeys: ["employee"], positionIds: [] },
    { id: "p-mgr", name: "部门主管", email: "manager@example.com", departmentId: "d-eng", directManagerId: "p-admin", roleKeys: ["department_manager"], positionIds: [] },
    { id: "p-admin", name: "行政管理员", email: "admin@example.com", departmentId: "d-root", directManagerId: null, roleKeys: ["admin"], positionIds: [] },
  ],
  roles: [],
};

const activeClient: ExternalApiClientRecord = {
  id: "client-1",
  name: "ERP 采购系统",
  clientKey: "erp_purchase",
  apiKeyPrefix: "oa_live_123456",
  webhookUrl: "https://erp.example.com/webhook",
  webhookSecret: "whsec_secret",
  allowedTemplates: [],
  isActive: true,
  lastUsedAt: "",
  createdAt: "2026-12-27",
};

describe("external API auth & workflow initiation", () => {
  it("authenticates valid Bearer API key and blocks disabled clients", async () => {
    const rawKey = "oa_live_valid_secret_key_for_test_123456";
    const keyHash = hashApiKey(rawKey);

    const makeMockClient = (isActive: boolean) => ({
      from: vi.fn(() => {
        const q = {
          select: vi.fn(() => q),
          eq: vi.fn(() => q),
          update: vi.fn(() => q),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: "client-1",
              name: "ERP 系统",
              client_key: "erp",
              api_key_prefix: "oa_live_valid_",
              api_key_hash: keyHash,
              webhook_url: "https://erp.example.com/hook",
              webhook_secret: "whsec_abc",
              allowed_templates: [],
              is_active: isActive,
              last_used_at: null,
              created_at: "2026-12-27T00:00:00Z",
            },
            error: null,
          }),
          then: (resolve: (v: { data: null; error: null }) => void) =>
            Promise.resolve(resolve({ data: null, error: null })),
        };
        return q;
      }),
    });

    const okRes = await authenticateExternalApiRequest(
      makeMockClient(true),
      new Headers({ Authorization: `Bearer ${rawKey}` }),
    );
    expect(okRes.ok).toBe(true);

    const disabledRes = await authenticateExternalApiRequest(
      makeMockClient(false),
      new Headers({ "X-OA-API-Key": rawKey }),
    );
    expect(disabledRes).toMatchObject({ ok: false, status: 403 });
  });

  it("replays identical Idempotency-Key and rejects mismatched payload with 409", async () => {
    const input = {
      externalBizId: "PO-001",
      creatorEmail: "employee@example.com",
      title: "采购审批单",
      body: "<p>测试正文</p>",
    };
    const fingerprint = buildIdempotencyRequestFingerprint(input);

    const mockClient = {
      from: vi.fn(() => {
        const q = {
          select: vi.fn(() => q),
          eq: vi.fn(() => q),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              request_hash: fingerprint,
              response_status: 201,
              response_body: { documentId: "doc-existing", status: "in_review" },
            },
            error: null,
          }),
        };
        return q;
      }),
    };

    const replayed = await createAndStartExternalWorkflow(mockClient, activeClient, input, {
      idempotencyKey: "idem-001",
      directoryOverride: directory,
    });
    expect(replayed).toMatchObject({
      ok: true,
      status: 201,
      replayed: true,
      data: { documentId: "doc-existing" },
    });

    const conflict = await createAndStartExternalWorkflow(
      mockClient,
      activeClient,
      { ...input, title: "被篡改的新标题" },
      { idempotencyKey: "idem-001", directoryOverride: directory },
    );
    expect(conflict).toMatchObject({ ok: false, status: 409 });
  });

  it("creates workflow with custom approval steps, uploads attachment and stores idempotency record", async () => {
    const insertedIdem: Array<Record<string, unknown>> = [];
    const rpc = vi.fn().mockResolvedValue({ data: [{ saved_document_id: "doc-new" }], error: null });
    const upload = vi.fn().mockResolvedValue({ data: { path: "ok" }, error: null });

    const mockClient = {
      from: vi.fn((table: string) => {
        const q = {
          select: vi.fn(() => q),
          eq: vi.fn(() => q),
          insert: vi.fn((row: Record<string, unknown>) => {
            if (table === "external_idempotency_keys") {
              insertedIdem.push(row);
            }
            return q;
          }),
          single: vi.fn().mockResolvedValue({ data: { id: "att-1" }, error: null }),
          maybeSingle: vi.fn().mockImplementation(async () => {
            if (table === "external_idempotency_keys") {
              return { data: null, error: null };
            }
            if (table === "document_templates") {
              return {
                data: {
                  id: "tpl-1",
                  key: "general_document",
                  name: "通用 OA 公文",
                  version: 1,
                  is_active: true,
                  flow_mode: "free_flow",
                  workflow_graph: null,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          }),
          then: (resolve: (v: { data: null; error: null }) => void) =>
            Promise.resolve(resolve({ data: null, error: null })),
        };
        return q;
      }),
      rpc,
      storage: {
        from: vi.fn(() => ({
          upload,
          remove: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      },
    };

    const res = await createAndStartExternalWorkflow(
      mockClient,
      activeClient,
      {
        externalBizId: "PO-2026-099",
        templateKey: "general_document",
        creatorEmail: "employee@example.com",
        title: "外部采购单审批",
        body: "<p>请审批采购申请</p>",
        approvalSteps: [
          { name: "主管审核", approvalMode: "serial", assigneeEmails: ["manager@example.com"] },
          { name: "终审", approvalMode: "countersign", assigneeEmails: ["admin@example.com"] },
        ],
        attachments: [
          {
            fileName: "采购清单.txt",
            contentType: "text/plain",
            bytes: new Uint8Array(Buffer.from("测试附件内容", "utf8")),
          },
        ],
      },
      { idempotencyKey: "idem-po-099", directoryOverride: directory },
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.status).toBe(201);
      expect(res.data.externalBizId).toBe("PO-2026-099");
      expect(res.data.pendingTaskCount).toBe(1);
      expect(Array.isArray(res.data.attachments)).toBe(true);
    }
    expect(rpc).toHaveBeenCalledWith(
      "service_create_and_start_external_document",
      expect.objectContaining({
        target_client_id: "client-1",
        creator_profile_id: "p-emp",
        doc_external_biz_id: "PO-2026-099",
      }),
    );
    expect(upload).toHaveBeenCalledTimes(1);
    expect(insertedIdem).toHaveLength(1);
  });
});
