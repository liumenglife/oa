import { describe, expect, it } from "vitest";
import {
  API_KEY_PREFIX,
  WEBHOOK_SECRET_PREFIX,
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  sha256Json,
  signWebhookPayload,
  verifyWebhookSignature,
} from "@/lib/integrations/crypto";

describe("integrations crypto & signature", () => {
  it("generates prefixed API keys with deterministic SHA-256 hash", () => {
    const first = generateApiKey();
    const second = generateApiKey();

    expect(first.rawKey.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(first.rawKey.length).toBeGreaterThan(40);
    expect(first.prefix).toBe(first.rawKey.slice(0, 14));
    expect(first.hash).toBe(hashApiKey(first.rawKey));
    expect(first.hash).not.toBe(second.hash);

    const secret = generateWebhookSecret();
    expect(secret.startsWith(WEBHOOK_SECRET_PREFIX)).toBe(true);
  });

  it("computes stable canonical JSON hash regardless of key order", () => {
    const h1 = sha256Json({ b: 2, a: 1, nested: { y: true, x: "ok" } });
    const h2 = sha256Json({ nested: { x: "ok", y: true }, a: 1, b: 2 });
    const h3 = sha256Json({ nested: { x: "changed", y: true }, a: 1, b: 2 });

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("signs and verifies webhook payloads with HMAC-SHA256", () => {
    const secret = "whsec_test_secret_123456";
    const ts = "1735300000";
    const body = JSON.stringify({ event: "workflow.approved", documentId: "doc-1" });

    const sig = signWebhookPayload(secret, ts, body);
    expect(sig.startsWith("sha256=")).toBe(true);
    expect(verifyWebhookSignature(secret, ts, body, sig)).toBe(true);
    expect(verifyWebhookSignature(secret, ts, `${body} `, sig)).toBe(false);
    expect(verifyWebhookSignature("wrong_secret", ts, body, sig)).toBe(false);
  });
});
