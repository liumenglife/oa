"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import {
  buildBatchDepartmentSealDrafts,
  listOrgSeals,
  normalizeSealColor,
  normalizeSealSizeMm,
  type SealType,
} from "@/lib/seals";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

export type SealActionResult =
  | { ok: true; message?: string; sealId?: string; count?: number }
  | { ok: false; error: string };

function str(formData: FormData, key: string) {
  const val = formData.get(key);
  return typeof val === "string" ? val.trim() : "";
}

function strList(formData: FormData, key: string) {
  return Array.from(
    new Set(
      formData
        .getAll(key)
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim()),
    ),
  );
}

function parseSealType(raw: string): SealType {
  if (raw === "dedicated" || raw === "personal") return raw;
  return "official";
}

function errorMessage(err: unknown) {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return "印章操作失败";
}

async function requireSealManager() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_seals")) {
    throw new Error("缺少印章管理权限（admin:manage_seals）");
  }
  return session.user;
}

function revalidateSealViews(documentId?: string) {
  revalidatePath("/admin/seals");
  revalidatePath("/admin/publish");
  revalidatePath("/home");
  if (documentId) {
    revalidatePath(`/documents/${documentId}`);
  }
}

export async function createOrgSealAction(formData: FormData): Promise<SealActionResult> {
  try {
    const actor = await requireSealManager();
    const name = str(formData, "name");
    const topText = str(formData, "topText");
    const centerText = str(formData, "centerText");
    const bottomCode = str(formData, "bottomCode");
    const departmentId = str(formData, "departmentId") || null;
    const sealType = parseSealType(str(formData, "sealType"));
    const color = normalizeSealColor(str(formData, "color"));
    const sizeMm = normalizeSealSizeMm(str(formData, "sizeMm"));
    const authorizedProfileIds = strList(formData, "authorizedProfileIds");

    if (!name) return { ok: false, error: "印章名称不能为空" };
    if (!topText) return { ok: false, error: "印章主体文字不能为空" };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("org_seals")
      .insert({
        name,
        department_id: departmentId,
        seal_type: sealType,
        top_text: topText,
        center_text: centerText,
        bottom_code: bottomCode,
        color,
        size_mm: sizeMm,
        authorized_profile_ids: authorizedProfileIds,
        is_active: true,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: actor.id,
      target_document_id: null,
      event_action: "seal.created",
      event_details: { sealId: data.id, name, sealType, departmentId },
    });

    revalidateSealViews();
    return { ok: true, sealId: data.id, message: `印章「${name}」已生成并启用。` };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function batchGenerateDepartmentSealsAction(
  formData: FormData,
): Promise<SealActionResult> {
  try {
    const actor = await requireSealManager();
    const selectedDepartmentIds = new Set(strList(formData, "departmentIds"));
    const color = normalizeSealColor(str(formData, "color"));
    const supabase = await createSupabaseServerClient();

    const [directory, existingSeals] = await Promise.all([
      loadOrgDirectory(supabase),
      listOrgSeals(supabase),
    ]);

    const allDrafts = buildBatchDepartmentSealDrafts(directory.departments, existingSeals);
    const targetDrafts =
      selectedDepartmentIds.size > 0
        ? allDrafts.filter((d) => selectedDepartmentIds.has(d.departmentId))
        : allDrafts;

    if (targetDrafts.length === 0) {
      return { ok: false, error: "所选组织均已生成印章，无需重复创建" };
    }

    const rows = targetDrafts.map((draft) => ({
      name: draft.name,
      department_id: draft.departmentId,
      seal_type: draft.sealType,
      top_text: draft.topText,
      center_text: draft.centerText,
      bottom_code: draft.bottomCode,
      color,
      size_mm: 42,
      authorized_profile_ids: [],
      is_active: true,
      created_by: actor.id,
    }));

    const { error } = await supabase.from("org_seals").insert(rows);
    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: actor.id,
      target_document_id: null,
      event_action: "seal.batch_generated",
      event_details: {
        count: rows.length,
        names: targetDrafts.map((d) => d.name),
      },
    });

    revalidateSealViews();
    return {
      ok: true,
      count: rows.length,
      message: `已按组织架构批量生成 ${rows.length} 枚部门印章。`,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateOrgSealAction(formData: FormData): Promise<SealActionResult> {
  try {
    const actor = await requireSealManager();
    const sealId = str(formData, "sealId");
    const name = str(formData, "name");
    const topText = str(formData, "topText");
    const centerText = str(formData, "centerText");
    const bottomCode = str(formData, "bottomCode");
    const departmentId = str(formData, "departmentId") || null;
    const sealType = parseSealType(str(formData, "sealType"));
    const color = normalizeSealColor(str(formData, "color"));
    const sizeMm = normalizeSealSizeMm(str(formData, "sizeMm"));
    const authorizedProfileIds = strList(formData, "authorizedProfileIds");

    if (!sealId) return { ok: false, error: "印章编号不能为空" };
    if (!name || !topText) return { ok: false, error: "印章名称与主体文字不能为空" };

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("org_seals")
      .update({
        name,
        department_id: departmentId,
        seal_type: sealType,
        top_text: topText,
        center_text: centerText,
        bottom_code: bottomCode,
        color,
        size_mm: sizeMm,
        authorized_profile_ids: authorizedProfileIds,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sealId);

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: actor.id,
      target_document_id: null,
      event_action: "seal.updated",
      event_details: { sealId, name, sealType },
    });

    revalidateSealViews();
    return { ok: true, sealId, message: `印章「${name}」配置已更新。` };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function toggleOrgSealAction(formData: FormData): Promise<SealActionResult> {
  try {
    const actor = await requireSealManager();
    const sealId = str(formData, "sealId");
    const nextActive = str(formData, "nextActive") === "true";
    if (!sealId) return { ok: false, error: "印章编号不能为空" };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("org_seals")
      .update({ is_active: nextActive, updated_at: new Date().toISOString() })
      .eq("id", sealId)
      .select("name")
      .single();

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: actor.id,
      target_document_id: null,
      event_action: "seal.toggled",
      event_details: { sealId, name: data?.name ?? "", isActive: nextActive },
    });

    revalidateSealViews();
    return {
      ok: true,
      message: nextActive ? "印章已重新启用。" : "印章已停用（历史已盖章文件不受影响）。",
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteOrgSealAction(formData: FormData): Promise<SealActionResult> {
  try {
    const actor = await requireSealManager();
    const sealId = str(formData, "sealId");
    if (!sealId) return { ok: false, error: "印章编号不能为空" };

    const supabase = await createSupabaseServerClient();
    const { count } = await supabase
      .from("seal_usages")
      .select("id", { count: "exact", head: true })
      .eq("seal_id", sealId);

    if ((count ?? 0) > 0) {
      return { ok: false, error: "该印章已有历史用印记录，为保证审计追溯不可删除，请改为「停用」。" };
    }

    const { data, error } = await supabase
      .from("org_seals")
      .delete()
      .eq("id", sealId)
      .select("name")
      .maybeSingle();

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    await supabase.rpc("append_audit_log", {
      actor_profile_id: actor.id,
      target_document_id: null,
      event_action: "seal.deleted",
      event_details: { sealId, name: data?.name ?? "" },
    });

    revalidateSealViews();
    return { ok: true, message: "未使用印章已删除。" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function applySealToDocumentAction(formData: FormData): Promise<SealActionResult> {
  try {
    const session = await getCurrentSession();
    if (!session.user) {
      redirect("/login");
    }

    const documentId = str(formData, "documentId");
    const sealId = str(formData, "sealId");
    const reason = str(formData, "reason");
    if (!documentId || !sealId) {
      return { ok: false, error: "请选择要加盖的电子印章" };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("apply_seal_to_document", {
      actor_profile_id: session.user.id,
      target_document_id: documentId,
      target_seal_id: sealId,
      usage_reason: reason,
    });

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    revalidateSealViews(documentId);
    return { ok: true, message: "电子印章已加盖至公文并记入用印台账。" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function revokeSealUsageAction(formData: FormData): Promise<SealActionResult> {
  try {
    const session = await getCurrentSession();
    if (!session.user) {
      redirect("/login");
    }

    const usageId = str(formData, "usageId");
    const documentId = str(formData, "documentId");
    if (!usageId) {
      return { ok: false, error: "用印记录编号不能为空" };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("revoke_seal_usage", {
      actor_profile_id: session.user.id,
      target_usage_id: usageId,
    });

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    revalidateSealViews(documentId || undefined);
    return { ok: true, message: "该条用印记录已撤销。" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
