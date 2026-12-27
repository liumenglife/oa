"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import type { BpmWorkflowGraph } from "@/lib/bpm/types";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  validateWorkflowTemplatePayload,
  type WorkflowTemplateField,
} from "@/lib/workflow-templates";

export type SaveWorkflowTemplateResult =
  | { ok: true; templateId: string }
  | { ok: false; error: string };

export type ToggleWorkflowTemplateResult = { ok: true } | { ok: false; error: string };

async function requireAdmin() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "admin:manage_workflows")) {
    throw new Error("缺少流程模板设计权限，无法执行流程配置操作");
  }
  return session.user;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "保存流程模板失败";
}

export async function saveWorkflowTemplateAction(payload: {
  templateId?: string | null;
  key: string;
  name: string;
  description: string;
  flowMode?: "fixed" | "free_flow";
  isActive: boolean;
  fields: WorkflowTemplateField[];
  workflowGraph: BpmWorkflowGraph;
}): Promise<SaveWorkflowTemplateResult> {
  try {
    await requireAdmin();
    const validation = validateWorkflowTemplatePayload({
      templateId: payload.templateId,
      key: payload.key,
      name: payload.name,
      fields: payload.fields,
      graph: payload.workflowGraph,
    });
    if (!validation.ok) {
      return validation;
    }

    const client = await createSupabaseServerClient();
    const { data, error } = await client.rpc("admin_save_workflow_template", {
      target_template_id: payload.templateId || null,
      template_key: payload.key.trim().toLowerCase(),
      template_name: payload.name.trim(),
      template_description: payload.description.trim(),
      template_fields: payload.fields,
      template_graph: payload.workflowGraph,
      template_is_active: payload.isActive,
      template_flow_mode: payload.flowMode ?? "fixed",
    });

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    const savedId = typeof data === "string" ? data : payload.templateId || "";
    revalidatePath("/admin/workflows");
    if (savedId) {
      revalidatePath(`/admin/workflows/${savedId}`);
    }
    revalidatePath("/documents/new");
    return savedId ? { ok: true, templateId: savedId } : { ok: false, error: "保存失败，未返回模板编号" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function toggleWorkflowTemplateAction(formData: FormData): Promise<ToggleWorkflowTemplateResult> {
  try {
    await requireAdmin();
    const templateId = String(formData.get("templateId") ?? "").trim();
    const nextActive = String(formData.get("nextActive") ?? "") === "true";
    if (!templateId) {
      return { ok: false, error: "模板编号不能为空" };
    }

    const client = await createSupabaseServerClient();
    const { error } = await client.rpc("admin_toggle_workflow_template", {
      target_template_id: templateId,
      next_is_active: nextActive,
    });

    if (error) {
      return { ok: false, error: errorMessage(error) };
    }

    revalidatePath("/admin/workflows");
    revalidatePath("/documents/new");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
