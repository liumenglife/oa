import type {
  ExternalApiClientRecord,
  ExternalWebhookDeliveryRecord,
  WebhookDeliveryStatus,
} from "@/lib/integrations/types";

type QueryLike = {
  select: (columns?: string) => QueryLike;
  order: (col: string, opts?: { ascending?: boolean }) => QueryLike;
  limit: (count: number) => QueryLike;
} & PromiseLike<{ data: unknown; error: unknown }>;

export type AdminIntegrationClient = {
  from: (table: string) => unknown;
};

function formatTime(value: string | null | undefined) {
  return value ? value.replace("T", " ").slice(0, 19) : "";
}

export async function listExternalIntegrationOverview(client: AdminIntegrationClient): Promise<{
  clients: ExternalApiClientRecord[];
  deliveries: ExternalWebhookDeliveryRecord[];
}> {
  const from = (table: string) => client.from(table) as QueryLike;

  const [clientsRes, deliveriesRes] = await Promise.all([
    from("external_api_clients")
      .select(
        "id,name,client_key,api_key_prefix,webhook_url,webhook_secret,allowed_templates,is_active,last_used_at,created_at",
      )
      .order("created_at", { ascending: false }),
    from("external_webhook_deliveries")
      .select(
        "id,client_id,document_id,event_type,target_url,payload,status,attempt_count,response_status,response_body,error_message,duration_ms,delivered_at,created_at,external_api_clients(name),documents(title,external_biz_id)",
      )
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const clients: ExternalApiClientRecord[] = (
    (clientsRes.data as Array<{
      id: string;
      name: string;
      client_key: string;
      api_key_prefix: string;
      webhook_url: string | null;
      webhook_secret: string;
      allowed_templates: string[] | null;
      is_active: boolean;
      last_used_at: string | null;
      created_at: string;
    }> | null) ?? []
  ).map((row) => ({
    id: row.id,
    name: row.name,
    clientKey: row.client_key,
    apiKeyPrefix: row.api_key_prefix,
    webhookUrl: row.webhook_url ?? "",
    webhookSecret: row.webhook_secret,
    allowedTemplates: Array.isArray(row.allowed_templates) ? row.allowed_templates : [],
    isActive: Boolean(row.is_active),
    lastUsedAt: formatTime(row.last_used_at),
    createdAt: formatTime(row.created_at),
  }));

  const deliveries: ExternalWebhookDeliveryRecord[] = (
    (deliveriesRes.data as Array<{
      id: string;
      client_id: string;
      document_id: string | null;
      event_type: string;
      target_url: string;
      payload: Record<string, unknown> | null;
      status: WebhookDeliveryStatus;
      attempt_count: number;
      response_status: number | null;
      response_body: string | null;
      error_message: string | null;
      duration_ms: number | null;
      delivered_at: string | null;
      created_at: string;
      external_api_clients?: { name?: string } | Array<{ name?: string }> | null;
      documents?:
        | { title?: string; external_biz_id?: string | null }
        | Array<{ title?: string; external_biz_id?: string | null }>
        | null;
    }> | null) ?? []
  ).map((row) => {
    const extClient = Array.isArray(row.external_api_clients)
      ? row.external_api_clients[0]
      : row.external_api_clients;
    const doc = Array.isArray(row.documents) ? row.documents[0] : row.documents;

    return {
      id: row.id,
      clientId: row.client_id,
      clientName: extClient?.name ?? "外部应用",
      documentId: row.document_id ?? null,
      documentTitle: doc?.title ?? "",
      externalBizId: doc?.external_biz_id ?? "",
      eventType: row.event_type,
      targetUrl: row.target_url,
      payload: row.payload && typeof row.payload === "object" ? row.payload : {},
      status:
        row.status === "success" || row.status === "failed" ? row.status : "pending",
      attemptCount: typeof row.attempt_count === "number" ? row.attempt_count : 0,
      responseStatus: typeof row.response_status === "number" ? row.response_status : null,
      responseBody: row.response_body ?? "",
      errorMessage: row.error_message ?? "",
      durationMs: typeof row.duration_ms === "number" ? row.duration_ms : null,
      deliveredAt: formatTime(row.delivered_at),
      createdAt: formatTime(row.created_at),
    };
  });

  return { clients, deliveries };
}
