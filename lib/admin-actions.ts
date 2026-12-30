"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import {
  addDepartment,
  addPosition,
  createAdminManagedUser,
  createCustomRole,
  deleteCustomRole,
  deleteDepartment,
  deletePosition,
  resetAdminUserPassword,
  updateAdminUserProfile,
  updateDepartment,
  updateDepartmentManager,
  updateRolePermissions,
  updateUserAssignment,
  type AdminMutationResult,
} from "@/lib/admin";
import type { OrgNodeType } from "@/lib/org-tree";
import { hasPermission, type PermissionKey } from "@/lib/permissions";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formValues(formData: FormData, key: string) {
  return formData
    .getAll(key)
    .flatMap((value) => (typeof value === "string" ? value.split(",") : []))
    .map((id) => id.trim())
    .filter(Boolean);
}

function parseOrgType(value: string): OrgNodeType {
  return value === "company" ? "company" : "department";
}

function parseSortOrder(value: string) {
  if (!value) {
    return undefined;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

type PermissionCheckResult =
  | { ok: true; actorProfileId: string }
  | { ok: false; denied: AdminMutationResult };

async function requireAdminPermission(
  permission: PermissionKey,
): Promise<PermissionCheckResult> {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (!hasPermission(session.user, permission)) {
    return { ok: false, denied: { ok: false, error: "无管理员权限" } };
  }
  return { ok: true, actorProfileId: session.user.id };
}

async function safeAppendAdminAudit(
  client: unknown,
  actorProfileId: string,
  action: string,
  details: Record<string, unknown>,
) {
  try {
    const rpcClient = client as {
      rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>;
    };
    if (typeof rpcClient?.rpc === "function") {
      await rpcClient.rpc("append_audit_log", {
        actor_profile_id: actorProfileId,
        target_document_id: null,
        event_action: action,
        event_details: details,
      });
    }
  } catch {
    // 审计日志补记不阻塞主流程
  }
}

export async function createDepartmentAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_org");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const name = formValue(formData, "name");
  const parentId = formValue(formData, "parentId") || null;
  const orgTypeRaw = formValue(formData, "orgType");
  const managerId = formValue(formData, "managerId");
  const sortOrder = parseSortOrder(formValue(formData, "sortOrder"));
  const result = await addDepartment(client, {
    name,
    parentId,
    ...(orgTypeRaw ? { orgType: parseOrgType(orgTypeRaw) } : {}),
    ...(managerId ? { managerId } : {}),
    ...(sortOrder !== undefined ? { sortOrder } : {}),
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.department_created", {
      departmentId: result.departmentId ?? null,
      name,
      parentId,
    });
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function updateDepartmentAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_org");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const departmentId = formValue(formData, "departmentId");
  const name = formValue(formData, "name");
  const result = await updateDepartment(client, {
    departmentId,
    name,
    orgType: parseOrgType(formValue(formData, "orgType")),
    parentId: formValue(formData, "parentId") || null,
    managerId: formValue(formData, "managerId") || null,
    sortOrder: parseSortOrder(formValue(formData, "sortOrder")) ?? 0,
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.department_updated", {
      departmentId,
      name,
    });
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function deleteDepartmentAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_org");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const departmentId = formValue(formData, "departmentId");
  const result = await deleteDepartment(client, departmentId);
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.department_deleted", {
      departmentId,
    });
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function updateDepartmentManagerAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_org");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const departmentId = formValue(formData, "departmentId");
  const managerId = formValue(formData, "managerId");
  const result = await updateDepartmentManager(client, {
    departmentId,
    managerId: managerId || null,
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.department_updated", {
      departmentId,
      managerId: managerId || null,
    });
    revalidatePath("/admin/organization");
  }
  return result;
}

export async function createPositionAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_org");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const name = formValue(formData, "name");
  const departmentId = formValue(formData, "departmentId");
  const result = await addPosition(client, {
    name,
    departmentId,
    parentPositionId: formValue(formData, "parentPositionId") || null,
    description: formValue(formData, "description"),
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.position_created", {
      positionId: result.positionId ?? null,
      name,
      departmentId,
    });
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function deletePositionAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_org");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const positionId = formValue(formData, "positionId");
  const result = await deletePosition(client, positionId);
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.position_deleted", {
      positionId,
    });
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function updateUserAssignmentAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_users");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const profileId = formValue(formData, "profileId");
  const departmentId = formValue(formData, "departmentId");
  const roleId = formValue(formData, "roleId");
  if (!profileId || !roleId) {
    return { ok: false, error: "用户和角色不能为空" };
  }

  const assignmentResult = await updateUserAssignment(client, { profileId, departmentId: departmentId || null, roleId });
  if (!assignmentResult.ok) {
    return assignmentResult;
  }

  await safeAppendAdminAudit(client, check.actorProfileId, "admin.user_updated", {
    profileId,
    departmentId: departmentId || null,
    roleId,
  });
  revalidatePath("/admin/users");
  return assignmentResult;
}

export async function updateAdminUserProfileAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_users");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const profileId = formValue(formData, "profileId");
  const statusRaw = formValue(formData, "status");
  const status = statusRaw === "disabled" ? "disabled" : "active";
  const result = await updateAdminUserProfile(client, {
    profileId,
    name: formValue(formData, "name"),
    departmentId: formValue(formData, "departmentId") || null,
    directManagerId: formValue(formData, "directManagerId") || null,
    status,
    roleId: formValue(formData, "roleId"),
    positionIds: formValues(formData, "positionIds"),
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.user_updated", {
      profileId,
      status,
    });
    revalidatePath("/admin/users");
    revalidatePath("/admin/organization");
  }
  return result;
}

export async function resetAdminUserPasswordAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_users");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const profileId = formValue(formData, "profileId");
  const result = await resetAdminUserPassword(createSupabaseServiceRoleClient(), client, {
    profileId,
    newPassword: formValue(formData, "newPassword"),
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.user_password_reset", {
      profileId,
    });
    revalidatePath("/admin/users");
  }
  return result;
}

export async function createManagedUserAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_users");
  if (!check.ok) {
    return check.denied;
  }

  const email = formValue(formData, "email");
  const name = formValue(formData, "name");
  const password = formValue(formData, "password");
  const departmentId = formValue(formData, "departmentId");
  const directManagerId = formValue(formData, "directManagerId");
  const roleId = formValue(formData, "roleId");
  const positionIds = formValues(formData, "positionIds");
  if (!email || !name || !password || !roleId) {
    return { ok: false, error: "姓名、邮箱、初始密码和角色不能为空" };
  }

  const client = await createSupabaseServerClient();
  const result = await createAdminManagedUser(createSupabaseServiceRoleClient(), client, {
    email,
    name,
    password,
    departmentId: departmentId || null,
    roleId,
    ...(directManagerId ? { directManagerId } : {}),
    ...(positionIds.length > 0 ? { positionIds } : {}),
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.user_created", {
      profileId: result.profileId ?? null,
      name,
      email,
    });
    revalidatePath("/admin/users");
    revalidatePath("/admin/organization");
  }
  return result;
}

export async function createRoleAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_roles");
  if (!check.ok) {
    return check.denied;
  }

  const client = await createSupabaseServerClient();
  const key = formValue(formData, "key");
  const name = formValue(formData, "name");
  const result = await createCustomRole(client, {
    key,
    name,
    description: formValue(formData, "description"),
  });
  if (result.ok) {
    await safeAppendAdminAudit(client, check.actorProfileId, "admin.role_created", {
      roleId: result.roleId ?? null,
      key,
      name,
    });
    revalidatePath("/admin/roles");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function deleteRoleAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_roles");
  if (!check.ok) {
    return check.denied;
  }

  const roleId = formValue(formData, "roleId");
  if (!roleId) {
    return { ok: false, error: "角色不能为空" };
  }

  const client = await createSupabaseServerClient();
  const result = await deleteCustomRole(client, roleId);
  if (result.ok) {
    revalidatePath("/admin/roles");
    revalidatePath("/admin/users");
    revalidatePath("/admin/workflows");
  }
  return result;
}

export async function updateRolePermissionsAction(formData: FormData): Promise<AdminMutationResult> {
  const check = await requireAdminPermission("admin:manage_roles");
  if (!check.ok) {
    return check.denied;
  }

  const permissionIds = formValues(formData, "permissionIds");
  const roleId = formValue(formData, "roleId");
  if (!roleId) {
    return { ok: false, error: "角色不能为空" };
  }

  const client = await createSupabaseServerClient();
  const result = await updateRolePermissions(client, roleId, permissionIds);
  if (result.ok) {
    revalidatePath("/admin/roles");
  }
  return result;
}
