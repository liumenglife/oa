"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import {
  addDepartment,
  addPosition,
  createAdminManagedUser,
  createCustomRole,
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

async function requireAdmin(): Promise<AdminMutationResult | null> {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (session.user.role !== "admin") {
    return { ok: false, error: "无管理员权限" };
  }
  return null;
}

export async function createDepartmentAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const orgTypeRaw = formValue(formData, "orgType");
  const managerId = formValue(formData, "managerId");
  const sortOrder = parseSortOrder(formValue(formData, "sortOrder"));
  const result = await addDepartment(await createSupabaseServerClient(), {
    name: formValue(formData, "name"),
    parentId: formValue(formData, "parentId") || null,
    ...(orgTypeRaw ? { orgType: parseOrgType(orgTypeRaw) } : {}),
    ...(managerId ? { managerId } : {}),
    ...(sortOrder !== undefined ? { sortOrder } : {}),
  });
  if (result.ok) {
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function updateDepartmentAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const result = await updateDepartment(await createSupabaseServerClient(), {
    departmentId: formValue(formData, "departmentId"),
    name: formValue(formData, "name"),
    orgType: parseOrgType(formValue(formData, "orgType")),
    parentId: formValue(formData, "parentId") || null,
    managerId: formValue(formData, "managerId") || null,
    sortOrder: parseSortOrder(formValue(formData, "sortOrder")) ?? 0,
  });
  if (result.ok) {
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function deleteDepartmentAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const result = await deleteDepartment(await createSupabaseServerClient(), formValue(formData, "departmentId"));
  if (result.ok) {
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function updateDepartmentManagerAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const departmentId = formValue(formData, "departmentId");
  const managerId = formValue(formData, "managerId");
  const result = await updateDepartmentManager(await createSupabaseServerClient(), {
    departmentId,
    managerId: managerId || null,
  });
  if (result.ok) {
    revalidatePath("/admin/organization");
  }
  return result;
}

export async function createPositionAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const result = await addPosition(await createSupabaseServerClient(), {
    name: formValue(formData, "name"),
    departmentId: formValue(formData, "departmentId"),
    parentPositionId: formValue(formData, "parentPositionId") || null,
    description: formValue(formData, "description"),
  });
  if (result.ok) {
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function deletePositionAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const result = await deletePosition(await createSupabaseServerClient(), formValue(formData, "positionId"));
  if (result.ok) {
    revalidatePath("/admin/organization");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function updateUserAssignmentAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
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

  revalidatePath("/admin/users");
  return assignmentResult;
}

export async function updateAdminUserProfileAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const statusRaw = formValue(formData, "status");
  const result = await updateAdminUserProfile(await createSupabaseServerClient(), {
    profileId: formValue(formData, "profileId"),
    name: formValue(formData, "name"),
    departmentId: formValue(formData, "departmentId") || null,
    directManagerId: formValue(formData, "directManagerId") || null,
    status: statusRaw === "disabled" ? "disabled" : "active",
    roleId: formValue(formData, "roleId"),
    positionIds: formValues(formData, "positionIds"),
  });
  if (result.ok) {
    revalidatePath("/admin/users");
    revalidatePath("/admin/organization");
  }
  return result;
}

export async function resetAdminUserPasswordAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const result = await resetAdminUserPassword(createSupabaseServiceRoleClient(), await createSupabaseServerClient(), {
    profileId: formValue(formData, "profileId"),
    newPassword: formValue(formData, "newPassword"),
  });
  if (result.ok) {
    revalidatePath("/admin/users");
  }
  return result;
}

export async function createManagedUserAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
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

  const result = await createAdminManagedUser(createSupabaseServiceRoleClient(), await createSupabaseServerClient(), {
    email,
    name,
    password,
    departmentId: departmentId || null,
    roleId,
    ...(directManagerId ? { directManagerId } : {}),
    ...(positionIds.length > 0 ? { positionIds } : {}),
  });
  if (result.ok) {
    revalidatePath("/admin/users");
    revalidatePath("/admin/organization");
  }
  return result;
}

export async function createRoleAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const result = await createCustomRole(await createSupabaseServerClient(), {
    key: formValue(formData, "key"),
    name: formValue(formData, "name"),
    description: formValue(formData, "description"),
  });
  if (result.ok) {
    revalidatePath("/admin/roles");
    revalidatePath("/admin/users");
  }
  return result;
}

export async function updateRolePermissionsAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const permissionIds = formValues(formData, "permissionIds");
  const roleId = formValue(formData, "roleId");
  if (!roleId) {
    return { ok: false, error: "角色不能为空" };
  }

  const result = await updateRolePermissions(await createSupabaseServerClient(), roleId, permissionIds);
  if (result.ok) {
    revalidatePath("/admin/roles");
  }
  return result;
}
