import { describe, expect, it, vi } from "vitest";
import { verifyWebhookSignature } from "@/lib/integrations/crypto";
import { dispatchWorkflowTerminalWebhookIfNeeded } from "@/lib/integrations/webhooks";

describe("external terminal webhook dispatcher", () => {
  it("dispatches signed workflow.approved webhook when external document reaches approved status", async () => {
    const updates: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ received: true }), { status: 200 }),
    );

    const mockServiceClient = {
      from: vi.fn((table: string) => {
        const q = {
          select: vi.fn(() => q),
          eq: vi.fn(() => q),
          order: vi.fn(() => q),
          insert: vi.fn(() => q),
          update: vi.fn((patch: Record<string, unknown>) => {
            if (table === "external_webhook_deliveries") {
              updates.push(patch);
            }
            return q;
          }),
          single: vi.fn().mockResolvedValue({ data: { id: "deliv-1" }, error: null }),
          maybeSingle: vi.fn().mockImplementation(async () => {
            if (table === "documents") {
              return {
                data: {
                  id: "doc-1",
                  title: "ERP 采购申请",
                  status: "approved",
                  urgency: "urgent",
                  current_step: "已完成",
                  form_data: { amount: 50000 },
                  external_client_id: "client-1",
                  external_biz_id: "PO-2026-088",
                  external_callback_url: "https://erp.example.com/callback",
                  completed_at: "2026-12-27T10:00:00Z",
                  updated_at: "2026-12-27T10:00:00Z",
                },
                error: null,
              };
            }
            if (table === "external_api_clients") {
              return {
                data: {
                  id: "client-1",
                  name: "ERP 采购系统",
                  client_key: "erp_purchase",
                  webhook_url: "https://erp.example.com/default",
                  webhook_secret: "whsec_verify_me_123",
                  is_active: true,
                },
                error: null,
              };
            }
            if (table === "profiles") {
              return {
                data: { id: "p-admin", name: "行政管理员", email: "admin@example.com" },
                error: null,
              };
            }
            return { data: null, error: null };
          }),
          then: (resolve: (v: { data: unknown; error: null }) => void) =>
            Promise.resolve(
              resolve({
                data:
                  table === "approval_tasks"
                    ? [
                        {
                          id: "t-1",
                          step_key: "final",
                          step_name: "行政终审",
                          task_status: "approved",
                          decision: "approved",
                          comment: "同意采购",
                          acted_at: "2026-12-27T10:00:00Z",
                          assignee: { name: "行政管理员", email: "admin@example.com" },
                        },
                      ]
                    : null,
                error: null,
              }),
            ),
        };
        return q;
      }),
    };

    const outcome = await dispatchWorkflowTerminalWebhookIfNeeded(
      "doc-1",
      "approved",
      "p-admin",
      "同意采购",
      { serviceClient: mockServiceClient, fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(outcome).toMatchObject({
      ok: true,
      deliveryId: "deliv-1",
      status: "success",
      responseStatus: 200,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe("https://erp.example.com/callback");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-OA-Event"]).toBe("workflow.approved");
    expect(
      verifyWebhookSignature(
        "whsec_verify_me_123",
        headers["X-OA-Timestamp"],
        String(init.body),
        headers["X-OA-Signature"],
      ),
    ).toBe(true);
    expect(updates[0]).toMatchObject({ status: "success", response_status: 200 });
  });

  it("does not dispatch terminal webhook when document is still in_review", async () => {
    const fetchMock = vi.fn();
    const mockServiceClient = {
      from: vi.fn(() => {
        const q = {
          select: vi.fn(() => q),
          eq: vi.fn(() => q),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: "doc-2",
              status: "in_review",
              external_client_id: "client-1",
            },
            error: null,
          }),
        };
        return q;
      }),
    };

    const outcome = await dispatchWorkflowTerminalWebhookIfNeeded(
      "doc-2",
      "approved",
      "p-mgr",
      "同意",
      { serviceClient: mockServiceClient, fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(outcome).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
