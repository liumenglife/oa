"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { approveDocumentTask } from "@/lib/approval-persistence";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { isRichTextEmpty, normalizeRichTextForStorage } from "@/lib/rich-text";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type PublishActionResult =
  | { ok: true; articleId: string; documentId?: string }
  | { ok: false; error: string };

export type UnpublishActionResult = { ok: true } | { ok: false; error: string };

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formStringList(formData: FormData, key: string) {
  return Array.from(
    new Set(
      formData
        .getAll(key)
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim()),
    ),
  );
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "发布操作失败";
}

function extractArticleId(data: unknown): string {
  if (Array.isArray(data)) {
    return extractArticleId(data[0]);
  }
  if (typeof data === "string") {
    return data;
  }
  if (
    data &&
    typeof data === "object" &&
    "published_article_id" in data &&
    typeof data.published_article_id === "string"
  ) {
    return data.published_article_id;
  }
  return "";
}

async function requireAdminSession() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, "portal:publish")) {
    throw new Error("缺少门户信息发布权限，无法执行发布管理操作");
  }
  return session.user;
}

function revalidatePortalViews(documentId?: string, articleId?: string) {
  revalidatePath("/home");
  revalidatePath("/workbench");
  revalidatePath("/admin/publish");
  revalidatePath("/tasks/todo");
  revalidatePath("/tasks/done");
  revalidatePath("/documents/mine");
  revalidatePath("/documents/cc");
  revalidatePath("/notifications");
  if (documentId) {
    revalidatePath(`/documents/${documentId}`);
  }
  if (articleId) {
    revalidatePath(`/portal/${articleId}`);
  }
}

/**
 * OA 管理员在「确认发布」节点核定正式文号、栏目、套红要素、可见范围、置顶后一键确认发布并完成 BPM 节点审批。
 */
export async function publishDocumentOnApproveAction(
  formData: FormData,
): Promise<PublishActionResult> {
  try {
    const admin = await requireAdminSession();
    const documentId = formString(formData, "documentId");
    const taskId = formString(formData, "taskId");
    const comment = formString(formData, "comment") || "OA 管理员已核定并确认发布";
    const category = formString(formData, "category") || "notice";
    const docNumber = formString(formData, "docNumber");
    const scopeType = formString(formData, "scopeType") || "all";
    const scopeDepartmentIds =
      scopeType === "departments" ? formStringList(formData, "scopeDepartmentIds") : [];
    const isPinned =
      formString(formData, "isPinned") === "on" || formString(formData, "isPinned") === "true";
    const coverImageUrl = formString(formData, "coverImageUrl");
    const summary = formString(formData, "summary");
    const headerOrgName = formString(formData, "headerOrgName");
    const recipientOrg = formString(formData, "recipientOrg");
    const signOrgName = formString(formData, "signOrgName");
    const issueDate = formString(formData, "issueDate");
    const printOrgName = formString(formData, "printOrgName");

    if (!documentId || !taskId) {
      return { ok: false, error: "缺少公文或待办任务标识" };
    }
    if (scopeType === "departments" && scopeDepartmentIds.length === 0) {
      return { ok: false, error: "按指定组织发布时，请至少选择一个机构或部门" };
    }

    const client = await createSupabaseServerClient();

    // 1. 先原子落盘正式发文记录（校验权限与发布字段合法性）
    const publishRes = await client.rpc("admin_upsert_published_article_for_document", {
      actor_profile_id: admin.id,
      target_document_id: documentId,
      article_category: category,
      article_doc_number: docNumber,
      article_scope_type: scopeType,
      article_scope_department_ids: scopeDepartmentIds,
      article_is_pinned: isPinned,
      article_cover_image_url: coverImageUrl,
      article_summary: summary,
      article_header_org_name: headerOrgName,
      article_recipient_org: recipientOrg,
      article_sign_org_name: signOrgName,
      article_issue_date: issueDate,
      article_print_org_name: printOrgName,
    });

    if (publishRes.error) {
      return { ok: false, error: errorMessage(publishRes.error) };
    }

    const articleId = extractArticleId(publishRes.data);

    // 2. 推进 BPM 流程审批节点（自动触发后续末尾抄送与流程归档）
    const approveRes = await approveDocumentTask(client, admin.id, taskId, comment);
    if (!approveRes.ok) {
      if (articleId) {
        await client.rpc("admin_unpublish_article", {
          actor_profile_id: admin.id,
          target_article_id: articleId,
        });
      }
      return { ok: false, error: approveRes.error };
    }

    revalidatePortalViews(documentId, articleId);
    return { ok: true, articleId, documentId };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * OA 管理员免前置审批快速发布集团新闻 / 红头文件 / 重要通知 / 规章制度到首页。
 */
export async function quickPublishArticleAction(
  formData: FormData,
): Promise<PublishActionResult> {
  try {
    const admin = await requireAdminSession();
    const title = formString(formData, "title");
    const rawBody = formString(formData, "body");
    const body = normalizeRichTextForStorage(rawBody);
    const category = formString(formData, "category") || "notice";
    const docNumber = formString(formData, "docNumber");
    const scopeType = formString(formData, "scopeType") || "all";
    const scopeDepartmentIds =
      scopeType === "departments" ? formStringList(formData, "scopeDepartmentIds") : [];
    const isPinned =
      formString(formData, "isPinned") === "on" || formString(formData, "isPinned") === "true";
    const coverImageUrl = formString(formData, "coverImageUrl");
    const summary = formString(formData, "summary");
    const headerOrgName = formString(formData, "headerOrgName");
    const recipientOrg = formString(formData, "recipientOrg");
    const signOrgName = formString(formData, "signOrgName");
    const issueDate = formString(formData, "issueDate");
    const printOrgName = formString(formData, "printOrgName");
    const sealId = formString(formData, "sealId");

    if (!title) {
      return { ok: false, error: "发布标题不能为空" };
    }
    if (!body || isRichTextEmpty(body)) {
      return { ok: false, error: "发布正文不能为空" };
    }
    if (scopeType === "departments" && scopeDepartmentIds.length === 0) {
      return { ok: false, error: "按指定组织发布时，请至少选择一个机构或部门" };
    }

    const client = await createSupabaseServerClient();
    const res = await client.rpc("admin_quick_publish_article", {
      actor_profile_id: admin.id,
      article_title: title,
      article_body: body,
      article_category: category,
      article_doc_number: docNumber,
      article_scope_type: scopeType,
      article_scope_department_ids: scopeDepartmentIds,
      article_is_pinned: isPinned,
      article_cover_image_url: coverImageUrl,
      article_summary: summary,
      article_header_org_name: headerOrgName,
      article_recipient_org: recipientOrg,
      article_sign_org_name: signOrgName,
      article_issue_date: issueDate,
      article_print_org_name: printOrgName,
    });

    if (res.error) {
      return { ok: false, error: errorMessage(res.error) };
    }

    const articleId = extractArticleId(res.data);
    if (articleId && sealId) {
      const sealRes = await client.rpc("apply_seal_to_article", {
        actor_profile_id: admin.id,
        target_article_id: articleId,
        target_seal_id: sealId,
        usage_reason: `快速发布门户公文：${title}`,
      });
      if (sealRes.error) {
        return { ok: false, error: `文章已发布但加盖印章失败：${errorMessage(sealRes.error)}` };
      }
    }
    revalidatePortalViews(undefined, articleId);
    revalidatePath("/admin/seals");
    return articleId
      ? { ok: true, articleId }
      : { ok: false, error: "发布成功但未返回文章编号" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateAndRepublishArticleAction(
  formData: FormData,
): Promise<PublishActionResult> {
  try {
    const admin = await requireAdminSession();
    const articleId = formString(formData, "articleId");
    const title = formString(formData, "title");
    const rawBody = formString(formData, "body");
    const body = normalizeRichTextForStorage(rawBody);
    const category = formString(formData, "category") || "notice";
    const docNumber = formString(formData, "docNumber");
    const scopeType = formString(formData, "scopeType") || "all";
    const scopeDepartmentIds =
      scopeType === "departments" ? formStringList(formData, "scopeDepartmentIds") : [];
    const isPinned =
      formString(formData, "isPinned") === "on" || formString(formData, "isPinned") === "true";
    const coverImageUrl = formString(formData, "coverImageUrl");
    const summary = formString(formData, "summary");
    const headerOrgName = formString(formData, "headerOrgName");
    const recipientOrg = formString(formData, "recipientOrg");
    const signOrgName = formString(formData, "signOrgName");
    const issueDate = formString(formData, "issueDate");
    const printOrgName = formString(formData, "printOrgName");
    const hasSealField = formData.has("sealId");
    const sealId = formString(formData, "sealId");
    const shouldRepublish = formString(formData, "shouldRepublish") !== "false";

    if (!articleId) {
      return { ok: false, error: "缺少待修订的文章编号" };
    }
    if (!title) {
      return { ok: false, error: "发布标题不能为空" };
    }
    if (!body || isRichTextEmpty(body)) {
      return { ok: false, error: "发布正文不能为空" };
    }
    if (scopeType === "departments" && scopeDepartmentIds.length === 0) {
      return { ok: false, error: "按指定组织发布时，请至少选择一个机构或部门" };
    }

    const client = await createSupabaseServerClient();
    const res = await client.rpc("admin_update_and_republish_article", {
      actor_profile_id: admin.id,
      target_article_id: articleId,
      article_title: title,
      article_body: body,
      article_category: category,
      article_doc_number: docNumber,
      article_scope_type: scopeType,
      article_scope_department_ids: scopeDepartmentIds,
      article_is_pinned: isPinned,
      article_cover_image_url: coverImageUrl,
      article_summary: summary,
      article_header_org_name: headerOrgName,
      article_recipient_org: recipientOrg,
      article_sign_org_name: signOrgName,
      article_issue_date: issueDate,
      article_print_org_name: printOrgName,
      should_republish: shouldRepublish,
    });

    if (res.error) {
      return { ok: false, error: errorMessage(res.error) };
    }

    const updatedId = extractArticleId(res.data) || articleId;
    if (hasSealField) {
      const sealRes = await client.rpc("apply_seal_to_article", {
        actor_profile_id: admin.id,
        target_article_id: updatedId,
        target_seal_id: sealId || null,
        usage_reason: sealId ? `修订门户公文加盖印章：${title}` : "",
      });
      if (sealRes.error) {
        return { ok: false, error: `修订已保存但更新印章失败：${errorMessage(sealRes.error)}` };
      }
    }
    revalidatePortalViews(undefined, updatedId);
    revalidatePath("/admin/seals");
    return { ok: true, articleId: updatedId };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function unpublishArticleAction(
  formData: FormData,
): Promise<UnpublishActionResult> {
  try {
    const admin = await requireAdminSession();
    const articleId = formString(formData, "articleId");
    const documentId = formString(formData, "documentId") || undefined;
    if (!articleId) {
      return { ok: false, error: "文章编号不能为空" };
    }

    const client = await createSupabaseServerClient();
    const res = await client.rpc("admin_unpublish_article", {
      actor_profile_id: admin.id,
      target_article_id: articleId,
    });

    if (res.error) {
      return { ok: false, error: errorMessage(res.error) };
    }

    revalidatePortalViews(documentId, articleId);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
