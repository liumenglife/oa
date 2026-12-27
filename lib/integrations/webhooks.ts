import type { ServiceSupabaseLike } from "@/lib/integrations/auth";
import { signWebhookPayload } from "@/lib/integrations/crypto";
import type { WebhookEventType } from "@/lib/integrations/types";
import { validateHttpCallbackUrl } from "@/lib/integrations/workflows";
import { isSupabaseConfigError } from "@/lib/supabase/config";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

const WEBHOOK_TIMEOUT_MS = 10_000;
const MAX_AUTO_ATTEMPTS = 2;

type QueryLike = {
  select: (columns?: string) => QueryLike;
  insert: (row: Record<string, unknown>) => QueryLike;
  update: (patch: Record<string, unknown>) => QueryLike;
  eq: (col: string, val: unknown) => QueryLike;
  order: (col: string, opts?: { ascending?: boolean }) => QueryLike;
  single: () => PromiseLike<{ data: unknown; error: unknown }>;
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
} & PromiseLike<{ data: unknown; error: unknown }>;

function fromTable(client: ServiceSupabaseLike, table: string): QueryLike {
  return client.from(table) as QueryLike;
}

export type WebhookAttemptOutcome = {
  ok: boolean;
  deliveryId: string;
  status: "success" | "failed";
  responseStatus: number | null;
  durationMs: number;
  errorMessage: string;
};

type FetchLike = typeof fetch;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function deliverWebhookRecord(
  serviceClient: ServiceSupabaseLike,
  delivery: {
    id: string;
    eventType: string;
    targetUrl: string;
    payload: Record<string, unknown>;
    previousAttempts: number;
  },
  webhookSecret: string,
  options?: { maxAttempts?: number; fetchImpl?: FetchLike },
): Promise<WebhookAttemptOutcome> {
  const maxAttempts = options?.maxAttempts ?? 1;
  const fetchFn = options?.fetchImpl ?? fetch;
  const rawBody = JSON.stringify(delivery.payload);

  let attemptCount = delivery.previousAttempts;
  let lastStatus: number | null = null;
  let lastBody = "";
  let lastError = "";
  let lastDurationMs = 0;
  let lastSignature = "";

  for (let i = 0; i < maxAttempts; i += 1) {
    attemptCount += 1;
    const timestamp = String(Math.floor(Date.now() / 1000));
    lastSignature = signWebhookPayload(webhookSecret, timestamp, rawBody);
    const startMs = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);

    try {
      const res = await fetchFn(delivery.targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "OA-MVP-Webhook/1.0",
          "X-OA-Event": delivery.eventType,
          "X-OA-Delivery-Id": delivery.id,
          "X-OA-Timestamp": timestamp,
          "X-OA-Signature": lastSignature,
        },
        body: rawBody,
        signal: controller.signal,
      });

      clearTimeout(timer);
      lastDurationMs = Date.now() - startMs;
      lastStatus = res.status;
      lastBody = (await res.text().catch(() => "")).slice(0, 1000);

      if (res.ok) {
        const nowIso = new Date().toISOString();
        await fromTable(serviceClient, "external_webhook_deliveries")
          .update({
            signature: lastSignature,
            status: "success",
            attempt_count: attemptCount,
            response_status: lastStatus,
            response_body: lastBody,
            error_message: "",
            duration_ms: lastDurationMs,
            delivered_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", delivery.id);

        return {
          ok: true,
          deliveryId: delivery.id,
          status: "success",
          responseStatus: lastStatus,
          durationMs: lastDurationMs,
          errorMessage: "",
        };
      }

      lastError = `目标接口返回非 2xx 状态码（HTTP ${res.status}）`;
    } catch (err) {
      clearTimeout(timer);
      lastDurationMs = Date.now() - startMs;
      lastStatus = null;
      lastError =
        err instanceof Error
          ? err.name === "AbortError"
            ? `回调请求超时（超过 ${WEBHOOK_TIMEOUT_MS / 1000} 秒）`
            : err.message
          : "回调网络请求失败";
    }

    if (i < maxAttempts - 1) {
      await sleep(350);
    }
  }

  const nowIso = new Date().toISOString();
  await fromTable(serviceClient, "external_webhook_deliveries")
    .update({
      signature: lastSignature,
      status: "failed",
      attempt_count: attemptCount,
      response_status: lastStatus,
      response_body: lastBody,
      error_message: lastError,
      duration_ms: lastDurationMs,
      updated_at: nowIso,
    })
    .eq("id", delivery.id);

  return {
    ok: false,
    deliveryId: delivery.id,
    status: "failed",
    responseStatus: lastStatus,
    durationMs: lastDurationMs,
    errorMessage: lastError,
  };
}

/**
 * 在公文终审通过或驳回退回起草后自动检查是否来自外部系统，若是则主动投递签名 Webhook 回调。
 * 异常全程隔离，绝不影响 OA 主审批事务。
 */
export async function dispatchWorkflowTerminalWebhookIfNeeded(
  documentId: string,
  trigger: "approved" | "rejected",
  actorProfileId: string,
  comment?: string,
  options?: { serviceClient?: ServiceSupabaseLike | null; fetchImpl?: FetchLike },
): Promise<WebhookAttemptOutcome | null> {
  try {
    const serviceClient = options?.serviceClient ?? createSupabaseServiceRoleClient();
    if (!serviceClient || !documentId) {
      return null;
    }

    const docRes = await fromTable(serviceClient, "documents")
      .select(
        "id,title,status,urgency,current_step,form_data,external_client_id,external_biz_id,external_callback_url,completed_at,updated_at",
      )
      .eq("id", documentId)
      .maybeSingle();

    if (docRes.error || !docRes.data) {
      return null;
    }

    const doc = docRes.data as {
      id: string;
      title: string;
      status: string;
      urgency: string;
      current_step: string;
      form_data: Record<string, unknown> | null;
      external_client_id: string | null;
      external_biz_id: string | null;
      external_callback_url: string | null;
      completed_at: string | null;
      updated_at: string;
    };

    if (!doc.external_client_id) {
      return null;
    }

    // 仅在真正到达终态时触发回调（中间节点审批通过时不发终审回调）
    let eventType: WebhookEventType | null = null;
    if (trigger === "approved" && doc.status === "approved") {
      eventType = "workflow.approved";
    } else if (trigger === "rejected" && doc.status === "draft") {
      eventType = "workflow.rejected";
    }
    if (!eventType) {
      return null;
    }

    const clientRes = await fromTable(serviceClient, "external_api_clients")
      .select("id,name,client_key,webhook_url,webhook_secret,is_active")
      .eq("id", doc.external_client_id)
      .maybeSingle();

    if (clientRes.error || !clientRes.data) {
      return null;
    }

    const extClient = clientRes.data as {
      id: string;
      name: string;
      client_key: string;
      webhook_url: string | null;
      webhook_secret: string;
      is_active: boolean;
    };

    const targetUrl = (doc.external_callback_url?.trim() || extClient.webhook_url?.trim() || "");
    const urlCheck = validateHttpCallbackUrl(targetUrl);
    if (!urlCheck.ok || !urlCheck.url) {
      return null;
    }

    const [actorRes, tasksRes] = await Promise.all([
      fromTable(serviceClient, "profiles")
        .select("id,name,email")
        .eq("id", actorProfileId)
        .maybeSingle(),
      fromTable(serviceClient, "approval_tasks")
        .select(
          "id,step_key,step_name,task_status,decision,comment,acted_at,assignee:profiles!approval_tasks_assignee_id_fkey(name,email)",
        )
        .eq("document_id", documentId)
        .order("created_at", { ascending: true }),
    ]);

    const actor = actorRes.data as { id: string; name: string; email: string } | null;
    const history = (
      (tasksRes.data as Array<{
        id: string;
        step_key: string;
        step_name: string | null;
        task_status: string;
        decision: string | null;
        comment: string | null;
        acted_at: string | null;
        assignee?: { name: string; email: string } | Array<{ name: string; email: string }> | null;
      }> | null) ?? []
    ).map((t) => {
      const assignee = Array.isArray(t.assignee) ? t.assignee[0] : t.assignee;
      return {
        taskId: t.id,
        stepName: t.step_name ?? t.step_key,
        status: t.task_status,
        decision: t.decision,
        comment: t.comment ?? "",
        actedAt: t.acted_at,
        assigneeName: assignee?.name ?? "",
        assigneeEmail: assignee?.email ?? "",
      };
    });

    const payload: Record<string, unknown> = {
      event: eventType,
      occurredAt: new Date().toISOString(),
      clientKey: extClient.client_key,
      documentId: doc.id,
      externalBizId: doc.external_biz_id ?? "",
      title: doc.title,
      status: doc.status,
      outcome: eventType === "workflow.approved" ? "approved" : "rejected",
      currentStep: doc.current_step,
      formData: doc.form_data ?? {},
      finalActor: actor ? { id: actor.id, name: actor.name, email: actor.email } : null,
      finalComment: comment?.trim() ?? "",
      completedAt: doc.completed_at ?? doc.updated_at,
      history,
    };

    const insertRes = await fromTable(serviceClient, "external_webhook_deliveries")
      .insert({
        client_id: extClient.id,
        document_id: doc.id,
        event_type: eventType,
        target_url: urlCheck.url,
        payload,
        status: "pending",
        attempt_count: 0,
      })
      .select("id")
      .single();

    if (insertRes.error || !insertRes.data) {
      return null;
    }

    const deliveryId = (insertRes.data as { id: string }).id;
    return await deliverWebhookRecord(
      serviceClient,
      {
        id: deliveryId,
        eventType,
        targetUrl: urlCheck.url,
        payload,
        previousAttempts: 0,
      },
      extClient.webhook_secret,
      { maxAttempts: MAX_AUTO_ATTEMPTS, fetchImpl: options?.fetchImpl },
    );
  } catch (err) {
    if (isSupabaseConfigError(err)) {
      return null;
    }
    console.warn("external.webhook_dispatch_failed", {
      documentId,
      trigger,
      message: err instanceof Error ? err.message : "unknown_error",
    });
    return null;
  }
}

export async function retryWebhookDelivery(
  serviceClient: ServiceSupabaseLike,
  deliveryId: string,
  options?: { fetchImpl?: FetchLike },
): Promise<WebhookAttemptOutcome | { ok: false; error: string }> {
  const deliveryRes = await fromTable(serviceClient, "external_webhook_deliveries")
    .select("id,client_id,event_type,target_url,payload,attempt_count")
    .eq("id", deliveryId)
    .maybeSingle();

  if (deliveryRes.error || !deliveryRes.data) {
    return { ok: false, error: "找不到指定的 Webhook 投递记录" };
  }

  const row = deliveryRes.data as {
    id: string;
    client_id: string;
    event_type: string;
    target_url: string;
    payload: Record<string, unknown>;
    attempt_count: number;
  };

  const clientRes = await fromTable(serviceClient, "external_api_clients")
    .select("webhook_secret")
    .eq("id", row.client_id)
    .maybeSingle();

  if (clientRes.error || !clientRes.data) {
    return { ok: false, error: "对应的外部接入应用不存在" };
  }

  const secret = (clientRes.data as { webhook_secret: string }).webhook_secret;
  return deliverWebhookRecord(
    serviceClient,
    {
      id: row.id,
      eventType: row.event_type,
      targetUrl: row.target_url,
      payload: row.payload,
      previousAttempts: row.attempt_count ?? 0,
    },
    secret,
    { maxAttempts: 1, fetchImpl: options?.fetchImpl },
  );
}

export async function sendTestWebhookForClient(
  serviceClient: ServiceSupabaseLike,
  clientId: string,
  options?: { fetchImpl?: FetchLike },
): Promise<WebhookAttemptOutcome | { ok: false; error: string }> {
  const clientRes = await fromTable(serviceClient, "external_api_clients")
    .select("id,name,client_key,webhook_url,webhook_secret")
    .eq("id", clientId)
    .maybeSingle();

  if (clientRes.error || !clientRes.data) {
    return { ok: false, error: "外部接入应用不存在" };
  }

  const extClient = clientRes.data as {
    id: string;
    name: string;
    client_key: string;
    webhook_url: string | null;
    webhook_secret: string;
  };

  const urlCheck = validateHttpCallbackUrl(extClient.webhook_url ?? "");
  if (!urlCheck.ok || !urlCheck.url) {
    return { ok: false, error: "请先为该应用配置有效的默认 Webhook 回调地址（http/https）" };
  }

  const payload = {
    event: "webhook.test",
    occurredAt: new Date().toISOString(),
    clientKey: extClient.client_key,
    clientName: extClient.name,
    message: "这是一条来自企业 OA 系统的 Webhook 连通性与 HMAC-SHA256 验签测试回调。",
  };

  const insertRes = await fromTable(serviceClient, "external_webhook_deliveries")
    .insert({
      client_id: extClient.id,
      document_id: null,
      event_type: "webhook.test",
      target_url: urlCheck.url,
      payload,
      status: "pending",
      attempt_count: 0,
    })
    .select("id")
    .single();

  if (insertRes.error || !insertRes.data) {
    return { ok: false, error: "创建测试投递记录失败" };
  }

  return deliverWebhookRecord(
    serviceClient,
    {
      id: (insertRes.data as { id: string }).id,
      eventType: "webhook.test",
      targetUrl: urlCheck.url,
      payload,
      previousAttempts: 0,
    },
    extClient.webhook_secret,
    { maxAttempts: 1, fetchImpl: options?.fetchImpl },
  );
}
