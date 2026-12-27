import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const API_KEY_PREFIX = "oa_live_";
export const WEBHOOK_SECRET_PREFIX = "whsec_";

export function generateApiKey() {
  const secretHex = randomBytes(24).toString("hex");
  const rawKey = `${API_KEY_PREFIX}${secretHex}`;
  return {
    rawKey,
    prefix: rawKey.slice(0, 14),
    hash: hashApiKey(rawKey),
  };
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey.trim()).digest("hex");
}

export function generateWebhookSecret(): string {
  return `${WEBHOOK_SECRET_PREFIX}${randomBytes(24).toString("hex")}`;
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * 稳定序列化任意 JSON 结构并计算 SHA-256，用于 Idempotency-Key 载荷一致性校验。
 */
function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        out[key] = canonicalizeJson(v);
      }
    }
    return out;
  }
  return value;
}

export function sha256Json(value: unknown): string {
  const serialized = JSON.stringify(canonicalizeJson(value));
  return createHash("sha256").update(serialized).digest("hex");
}

/**
 * 生成标准 Webhook 签名头：`sha256=<HMAC-SHA256(secret, `${timestamp}.${rawBody}`)>`
 */
export function signWebhookPayload(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
  signatureHeader: string,
): boolean {
  if (!secret || !timestamp || !signatureHeader) {
    return false;
  }
  const expected = signWebhookPayload(secret, timestamp, rawBody);
  return timingSafeEqualString(expected, signatureHeader.trim());
}
