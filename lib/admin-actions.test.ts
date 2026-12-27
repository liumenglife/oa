import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServiceRoleClient: vi.fn(),
  createSupabaseServerClient: vi.fn(),
}));

vi.mock("@/lib/admin", () => ({
  addDepartment: vi.fn(),
  createAdminManagedUser: vi.fn(),
  updateDepartmentManager: vi.fn(),
  updateUserAssignment: vi.fn(),
  validateUserAssignment: vi.fn(),
  updateProfileDepartment: vi.fn(),
  updateProfileRole: vi.fn(),
  updateRolePermissions: vi.fn(),
}));

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/lib/auth";
import { addDepartment, createAdminManagedUser, updateDepartmentManager, updateProfileDepartment, updateProfileRole, updateRolePermissions, updateUserAssignment, validateUserAssignment } from "@/lib/admin";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { createDepartmentAction, createManagedUserAction, updateDepartmentManagerAction, updateRolePermissionsAction, updateUserAssignmentAction } from "@/lib/admin-actions";

const mockedSession = vi.mocked(getCurrentSession);
const mockedCreateClient = vi.mocked(createSupabaseServerClient);
const mockedCreateServiceRoleClient = vi.mocked(createSupabaseServiceRoleClient);
const mockedAddDepartment = vi.mocked(addDepartment);
const mockedCreateAdminManagedUser = vi.mocked(createAdminManagedUser);
const mockedUpdateDepartmentManager = vi.mocked(updateDepartmentManager);
const mockedUpdateUserAssignment = vi.mocked(updateUserAssignment);
const mockedValidateUserAssignment = vi.mocked(validateUserAssignment);
const mockedUpdateProfileDepartment = vi.mocked(updateProfileDepartment);
const mockedUpdateProfileRole = vi.mocked(updateProfileRole);
const mockedUpdateRolePermissions = vi.mocked(updateRolePermissions);

function formData(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedCreateClient.mockResolvedValue({} as Awaited<ReturnType<typeof createSupabaseServerClient>>);
  mockedCreateServiceRoleClient.mockReturnValue(null);
});

describe("admin action gate", () => {
  it("redirects unauthenticated users to login before mutating", async () => {
    mockedSession.mockResolvedValue({ user: null });

    await expect(createDepartmentAction(formData({ name: "财务部" }))).rejects.toThrow("REDIRECT:/login");
    expect(mockedAddDepartment).not.toHaveBeenCalled();
    expect(mockedCreateAdminManagedUser).not.toHaveBeenCalled();
  });

  it("returns forbidden for non-admin users before mutating", async () => {
    mockedSession.mockResolvedValue({ user: { id: "profile-1", name: "员工", email: "e@example.com", role: "employee" } });

    await expect(updateUserAssignmentAction(formData({ profileId: "profile-1", departmentId: "dept-1", roleId: "role-1" }))).resolves.toEqual({ ok: false, error: "无管理员权限" });
    expect(mockedUpdateProfileDepartment).not.toHaveBeenCalled();
    expect(mockedUpdateProfileRole).not.toHaveBeenCalled();
  });
});

describe("admin actions", () => {
  beforeEach(() => {
    mockedSession.mockResolvedValue({ user: { id: "admin-1", name: "管理员", email: "admin@example.com", role: "admin" } });
  });

  it("creates a department and revalidates admin organization page", async () => {
    mockedAddDepartment.mockResolvedValue({ ok: true, departmentId: "dept-2" });

    await expect(createDepartmentAction(formData({ name: "财务部", parentId: "dept-1" }))).resolves.toEqual({ ok: true, departmentId: "dept-2" });
    expect(mockedAddDepartment).toHaveBeenCalledWith({}, { name: "财务部", parentId: "dept-1" });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/organization");
  });

  it("returns an error without revalidating when department creation fails", async () => {
    mockedAddDepartment.mockResolvedValue({ ok: false, error: "部门已存在" });

    await expect(createDepartmentAction(formData({ name: "财务部" }))).resolves.toEqual({ ok: false, error: "部门已存在" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("updates user assignment through one atomic service call then revalidates users page", async () => {
    mockedUpdateUserAssignment.mockResolvedValue({ ok: true });

    await expect(updateUserAssignmentAction(formData({ profileId: "profile-1", departmentId: "dept-1", roleId: "role-1" }))).resolves.toEqual({ ok: true });
    expect(mockedUpdateUserAssignment).toHaveBeenCalledWith({}, { profileId: "profile-1", departmentId: "dept-1", roleId: "role-1" });
    expect(mockedValidateUserAssignment).not.toHaveBeenCalled();
    expect(mockedUpdateProfileDepartment).not.toHaveBeenCalled();
    expect(mockedUpdateProfileRole).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/admin/users");
  });

  it("creates a managed user with service role client then revalidates users page", async () => {
    const serviceClient = { service: true } as unknown as Awaited<ReturnType<typeof createSupabaseServiceRoleClient>>;
    mockedCreateServiceRoleClient.mockReturnValue(serviceClient);
    mockedCreateAdminManagedUser.mockResolvedValue({ ok: true, profileId: "profile-new" });

    await expect(createManagedUserAction(formData({
      email: "new.user@example.com",
      name: "新用户",
      password: "password123",
      departmentId: "dept-1",
      roleId: "role-1",
    }))).resolves.toEqual({ ok: true, profileId: "profile-new" });

    expect(mockedCreateAdminManagedUser).toHaveBeenCalledWith(serviceClient, {}, {
      email: "new.user@example.com",
      name: "新用户",
      password: "password123",
      departmentId: "dept-1",
      roleId: "role-1",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/users");
  });

  it("returns an error before creating managed user when required fields are missing", async () => {
    await expect(createManagedUserAction(formData({ email: "", name: "新用户", password: "", departmentId: "dept-1", roleId: "role-1" }))).resolves.toEqual({ ok: false, error: "姓名、邮箱、初始密码和角色不能为空" });
    expect(mockedCreateAdminManagedUser).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("maps an empty user assignment department to null", async () => {
    mockedUpdateUserAssignment.mockResolvedValue({ ok: true });

    await expect(updateUserAssignmentAction(formData({ profileId: "profile-1", departmentId: "", roleId: "role-1" }))).resolves.toEqual({ ok: true });
    expect(mockedUpdateUserAssignment).toHaveBeenCalledWith({}, { profileId: "profile-1", departmentId: null, roleId: "role-1" });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/users");
  });

  it("returns an error before mutating when user assignment ids are missing", async () => {
    await expect(updateUserAssignmentAction(formData({ profileId: "profile-1", departmentId: "dept-1", roleId: "" }))).resolves.toEqual({ ok: false, error: "用户和角色不能为空" });
    expect(mockedUpdateUserAssignment).not.toHaveBeenCalled();
    expect(mockedValidateUserAssignment).not.toHaveBeenCalled();
    expect(mockedUpdateProfileDepartment).not.toHaveBeenCalled();
    expect(mockedUpdateProfileRole).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("returns an error without follow-up writes or revalidation when atomic user assignment fails", async () => {
    mockedUpdateUserAssignment.mockResolvedValue({ ok: false, error: "部门不存在" });

    await expect(updateUserAssignmentAction(formData({ profileId: "profile-1", departmentId: "missing-dept", roleId: "role-1" }))).resolves.toEqual({ ok: false, error: "部门不存在" });
    expect(mockedUpdateUserAssignment).toHaveBeenCalledWith({}, { profileId: "profile-1", departmentId: "missing-dept", roleId: "role-1" });
    expect(mockedValidateUserAssignment).not.toHaveBeenCalled();
    expect(mockedUpdateProfileDepartment).not.toHaveBeenCalled();
    expect(mockedUpdateProfileRole).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("updates role permissions then revalidates roles page", async () => {
    mockedUpdateRolePermissions.mockResolvedValue({ ok: true });

    await expect(updateRolePermissionsAction(formData({ roleId: "role-1", permissionIds: "perm-1,perm-2" }))).resolves.toEqual({ ok: true });
    expect(mockedUpdateRolePermissions).toHaveBeenCalledWith({}, "role-1", ["perm-1", "perm-2"]);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/roles");
  });

  it("returns an error before mutating when role id is missing", async () => {
    await expect(updateRolePermissionsAction(formData({ roleId: "", permissionIds: "perm-1" }))).resolves.toEqual({ ok: false, error: "角色不能为空" });
    expect(mockedUpdateRolePermissions).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("returns an error without revalidating when role permission update fails", async () => {
    mockedUpdateRolePermissions.mockResolvedValue({ ok: false, error: "权限更新失败" });

    await expect(updateRolePermissionsAction(formData({ roleId: "role-1", permissionIds: "perm-1" }))).resolves.toEqual({ ok: false, error: "权限更新失败" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("updates department manager and revalidates admin organization page", async () => {
    mockedUpdateDepartmentManager.mockResolvedValue({ ok: true, departmentId: "dept-1" });

    await expect(updateDepartmentManagerAction(formData({ departmentId: "dept-1", managerId: "profile-2" }))).resolves.toEqual({ ok: true, departmentId: "dept-1" });
    expect(mockedUpdateDepartmentManager).toHaveBeenCalledWith({}, { departmentId: "dept-1", managerId: "profile-2" });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/organization");
  });
});
