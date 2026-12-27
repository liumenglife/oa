"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { generateApiKey, generateWebhookSecret } from "@/lib/integrations/crypto";
import {
  retryWebhookDelivery,
  sendTestWebhookForClient,
} from "@/lib/integrations/webhooks";
import { validateHttpCallbackUrl } from "@/lib/integrations/workflows";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export type CreateApiClientResult =
  | {
      ok: true;
      clientId: string;
      name: string;
      clientKey: string;
      rawApiKey: string;
      webhookSecret: string;
    }
  | { ok: false; error: string };

export type RotateApiKeyResult =
  | { ok: true; clientId: string; rawApiKey: string; webhookSecret?: string }
  | { ok: false; error: string };

export type SimpleIntegrationResult = { ok: true; message?: string } | { ok: false; error: string };

function formStr(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formList(formData: FormData, key: string) {
  return Array.from(
    new Set(
      formData
        .getAll(key)
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim()),
    ),
  );
}

function errorMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return "操作失败";
}

async function requireAdmin() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_integrations")) {
    throw new Error("缺少开放接口管理权限，无法执行该操作");
  }
  return session.user;
}

export async function createExternalApiClientAction(
  formData: FormData,
): Promise<CreateApiClientResult> {
  try {
    const admin = await requireAdmin();
    const name = formStr(formData, "name");
    const rawKeyInput = formStr(formData, "clientKey")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const webhookUrlRaw = formStr(formData, "webhookUrl");
    const allowedTemplates = formList(formData, "allowedTemplates");

    if (!name) {
      return { ok: false, error: "外部系统名称不能为空" };
    }
    const clientKey = rawKeyInput || `app_${Date.now().toString(36)}`;
    const urlCheck = validateHttpCallbackUrl(webhookUrlRaw);
    if (!urlCheck.ok) {
      return { ok: false, error: urlCheck.error };
    }

    const generated = generateApiKey();
    const webhookSecret = generateWebhookSecret();
    const supabase = await createSupabaseServerClient();

    const { data, error } = await supabase
      .from("external_api_clients")
      .insert({
        name,
        client_key: clientKey,
        api_key_prefix: generated.prefix,
        api_key_hash: generated.hash,
        webhook_url: urlCheck.url,
        webhook_secret: webhookSecret,
        allowed_templates: allowedTemplates,
        is_active: true,
        created_by: admin.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      const msg = errorMessage(error);
      if (msg.includes("duplicate key") || msg.includes("unique")) {
        return { ok: false, error: `系统标识「${clientKey}」已存在，请更换其他标识` };
      }
      return { ok: false, error: msg };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: admin.id,
      target_document_id: null,
      event_action: "integration.client_created",
      event_details: { clientId: data.id, clientKey, name },
    });

    revalidatePath("/admin/integrations");
    return {
      ok: true,
      clientId: data.id,
      name,
      clientKey,
      rawApiKey: generated.rawKey,
      webhookSecret,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateExternalApiClientAction(
  formData: FormData,
): Promise<SimpleIntegrationResult> {
  try {
    const admin = await requireAdmin();
    const clientId = formStr(formData, "clientId");
    const name = formStr(formData, "name");
    const webhookUrlRaw = formStr(formData, "webhookUrl");
    const isActive = formStr(formData, "isActive") === "true";
    const allowedTemplates = formList(formData, "allowedTemplates");

    if (!clientId) {
      return { ok: false, error: "缺少应用标识" };
    }
    if (!name) {
      return { ok: false, error: "外部系统名称不能为空" };
    }
    const urlCheck = validateHttpCallbackUrl(webhookUrlRaw);
    if (!urlCheck.ok) {
      return { ok: false, error: urlCheck.error };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("external_api_clients")
      .update({
        name,
        webhook_url: urlCheck.url,
        allowed_templates: allowedTemplates,
        is_active: isActive,
        updated_at: new Date().toISOString(),
      })
      .eq("id", clientId);

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: admin.id,
      target_document_id: null,
      event_action: "integration.client_updated",
      event_details: { clientId, name, isActive },
    });

    revalidatePath("/admin/integrations");
    return { ok: true, message: "应用配置已保存" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function rotateExternalApiKeyAction(
  formData: FormData,
): Promise<RotateApiKeyResult> {
  try {
    const admin = await requireAdmin();
    const clientId = formStr(formData, "clientId");
    const alsoRotateSecret = formStr(formData, "rotateSecret") === "true";
    if (!clientId) {
      return { ok: false, error: "缺少应用标识" };
    }

    const generated = generateApiKey();
    const nextSecret = alsoRotateSecret ? generateWebhookSecret() : undefined;
    const supabase = await createSupabaseServerClient();

    const patch: Record<string, unknown> = {
      api_key_prefix: generated.prefix,
      api_key_hash: generated.hash,
      updated_at: new Date().toISOString(),
    };
    if (nextSecret) {
      patch.webhook_secret = nextSecret;
    }

    const { error } = await supabase
      .from("external_api_clients")
      .update(patch)
      .eq("id", clientId);

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: admin.id,
      target_document_id: null,
      event_action: "integration.api_key_rotated",
      event_details: { clientId, alsoRotateSecret },
    });

    revalidatePath("/admin/integrations");
    return {
      ok: true,
      clientId,
      rawApiKey: generated.rawKey,
      ...(nextSecret ? { webhookSecret: nextSecret } : {}),
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteExternalApiClientAction(
  formData: FormData,
): Promise<SimpleIntegrationResult> {
  try {
    const admin = await requireAdmin();
    const clientId = formStr(formData, "clientId");
    if (!clientId) {
      return { ok: false, error: "缺少应用标识" };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("external_api_clients")
      .delete()
      .eq("id", clientId);

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: admin.id,
      target_document_id: null,
      event_action: "integration.client_deleted",
      event_details: { clientId },
    });

    revalidatePath("/admin/integrations");
    return { ok: true, message: "已删除外部接入应用" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function testExternalWebhookAction(
  formData: FormData,
): Promise<SimpleIntegrationResult> {
  try {
    await requireAdmin();
    const clientId = formStr(formData, "clientId");
    if (!clientId) {
      return { ok: false, error: "缺少应用标识" };
    }
    const serviceClient = createSupabaseServiceRoleClient();
    if (!serviceClient) {
      return { ok: false, error: "服务端未配置 SUPABASE_SERVICE_ROLE_KEY" };
    }

    const outcome = await sendTestWebhookForClient(serviceClient, clientId);
    revalidatePath("/admin/integrations");

    if (!outcome.ok) {
      const errMsg = "error" in outcome ? outcome.error : outcome.errorMessage;
      return { ok: false, error: errMsg };
    }
    return {
      ok: true,
      message: `测试回调发送成功（HTTP ${outcome.responseStatus ?? 200}，耗时 ${outcome.durationMs} ms）`,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function retryExternalWebhookAction(
  formData: FormData,
): Promise<SimpleIntegrationResult> {
  try {
    await requireAdmin();
    const deliveryId = formStr(formData, "deliveryId");
    if (!deliveryId) {
      return { ok: false, error: "缺少投递记录编号" };
    }
    const serviceClient = createSupabaseServiceRoleClient();
    if (!serviceClient) {
      return { ok: false, error: "服务端未配置 SUPABASE_SERVICE_ROLE_KEY" };
    }

    const outcome = await retryWebhookDelivery(serviceClient, deliveryId);
    revalidatePath("/admin/integrations");

    if (!outcome.ok) {
      const errMsg = "error" in outcome ? outcome.error : outcome.errorMessage;
      return { ok: false, error: errMsg };
    }
    return {
      ok: true,
      message: `Webhook 重推成功（HTTP ${outcome.responseStatus ?? 200}，耗时 ${outcome.durationMs} ms）`,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
