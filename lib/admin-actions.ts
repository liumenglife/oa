"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import {
  addDepartment,
  createAdminManagedUser,
  updateDepartmentManager,
  updateRolePermissions,
  updateUserAssignment,
  type AdminMutationResult,
} from "@/lib/admin";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formValues(formData: FormData, key: string) {
  return formData.getAll(key).flatMap((value) => typeof value === "string" ? value.split(",") : []).map((id) => id.trim()).filter(Boolean);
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

  const managerId = formValue(formData, "managerId");
  const result = await addDepartment(await createSupabaseServerClient(), {
    name: formValue(formData, "name"),
    parentId: formValue(formData, "parentId") || null,
    ...(managerId ? { managerId } : {}),
  });
  if (result.ok) {
    revalidatePath("/admin/organization");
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

export async function createManagedUserAction(formData: FormData): Promise<AdminMutationResult> {
  const denied = await requireAdmin();
  if (denied) {
    return denied;
  }

  const email = formValue(formData, "email");
  const name = formValue(formData, "name");
  const password = formValue(formData, "password");
  const departmentId = formValue(formData, "departmentId");
  const roleId = formValue(formData, "roleId");
  if (!email || !name || !password || !roleId) {
    return { ok: false, error: "姓名、邮箱、初始密码和角色不能为空" };
  }

  const result = await createAdminManagedUser(createSupabaseServiceRoleClient(), await createSupabaseServerClient(), {
    email,
    name,
    password,
    departmentId: departmentId || null,
    roleId,
  });
  if (result.ok) {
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
