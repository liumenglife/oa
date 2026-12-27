import { hashApiKey, timingSafeEqualString } from "@/lib/integrations/crypto";
import type { ExternalApiClientRecord } from "@/lib/integrations/types";

type ClientRow = {
  id: string;
  name: string;
  client_key: string;
  api_key_prefix: string;
  api_key_hash: string;
  webhook_url: string | null;
  webhook_secret: string;
  allowed_templates: string[] | null;
  is_active: boolean;
  last_used_at: string | null;
  created_at: string;
};

type QueryLike = {
  select: (columns?: string) => QueryLike;
  eq: (col: string, val: unknown) => QueryLike;
  update: (patch: Record<string, unknown>) => QueryLike;
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
} & PromiseLike<{ data: unknown; error: unknown }>;

export type ServiceSupabaseLike = {
  from: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  storage?: {
    from: (bucket: string) => {
      upload: (
        path: string,
        data: Blob | Buffer | Uint8Array | File,
        options?: { contentType?: string; upsert?: boolean },
      ) => PromiseLike<{ data: unknown; error: unknown }>;
      remove: (paths: string[]) => PromiseLike<{ data: unknown; error: unknown }>;
    };
  };
};

export function extractApiKeyFromHeaders(headers: Headers): string {
  const authHeader = headers.get("authorization") ?? "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  return (headers.get("x-oa-api-key") ?? "").trim();
}

export type ExternalAuthResult =
  | { ok: true; client: ExternalApiClientRecord }
  | { ok: false; status: 401 | 403; error: string };

export async function authenticateExternalApiRequest(
  serviceClient: ServiceSupabaseLike,
  headers: Headers,
): Promise<ExternalAuthResult> {
  const rawKey = extractApiKeyFromHeaders(headers);
  if (!rawKey) {
    return {
      ok: false,
      status: 401,
      error: "缺少外部接口认证凭证，请在请求头传递 Authorization: Bearer <API_KEY> 或 X-OA-API-Key",
    };
  }

  const keyHash = hashApiKey(rawKey);
  const query = serviceClient.from("external_api_clients") as QueryLike;
  const { data, error } = await query
    .select(
      "id,name,client_key,api_key_prefix,api_key_hash,webhook_url,webhook_secret,allowed_templates,is_active,last_used_at,created_at",
    )
    .eq("api_key_hash", keyHash)
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      status: 401,
      error: "API Key 无效或不存在",
    };
  }

  const row = data as ClientRow;
  if (!timingSafeEqualString(row.api_key_hash, keyHash)) {
    return { ok: false, status: 401, error: "API Key 校验失败" };
  }

  if (!row.is_active) {
    return { ok: false, status: 403, error: `外部接入应用「${row.name}」已被停用` };
  }

  // 异步更新最近调用时间（失败不影响主流程）
  const updateQuery = serviceClient.from("external_api_clients") as QueryLike;
  void Promise.resolve(
    updateQuery.update({ last_used_at: new Date().toISOString() }).eq("id", row.id),
  ).catch(() => undefined);

  return {
    ok: true,
    client: {
      id: row.id,
      name: row.name,
      clientKey: row.client_key,
      apiKeyPrefix: row.api_key_prefix,
      webhookUrl: row.webhook_url ?? "",
      webhookSecret: row.webhook_secret,
      allowedTemplates: Array.isArray(row.allowed_templates) ? row.allowed_templates : [],
      isActive: row.is_active,
      lastUsedAt: row.last_used_at ?? "",
      createdAt: row.created_at,
    },
  };
}
