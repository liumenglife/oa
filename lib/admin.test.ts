import { describe, expect, it, vi } from "vitest";
import {
  addDepartment,
  addPosition,
  createAdminManagedUser,
  createCustomRole,
  deleteDepartment,
  getAdminDashboardData,
  resetAdminUserPassword,
  updateAdminUserProfile,
  updateDepartment,
  updateProfileDepartment,
  updateProfileRole,
  updateRolePermissions,
  validateUserAssignment,
  type AdminSupabaseClient,
} from "@/lib/admin";

function createQuery(data: unknown, error: unknown = null) {
  const query = {
    select: vi.fn(() => query),
    order: vi.fn(() => query),
    insert: vi.fn(() => query),
    update: vi.fn(() => query),
    upsert: vi.fn(() => query),
    delete: vi.fn(() => query),
    eq: vi.fn(() => query),
    neq: vi.fn(() => query),
    in: vi.fn(() => query),
    single: vi.fn(async () => ({ data, error })),
    then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => resolve({ data, error }),
  };
  return query;
}

function createStepQuery(steps: { data?: unknown; error?: unknown }[]) {
  let index = 0;
  const query = {
    select: vi.fn(() => query),
    order: vi.fn(() => query),
    insert: vi.fn(() => query),
    update: vi.fn(() => query),
    upsert: vi.fn(() => query),
    delete: vi.fn(() => query),
    eq: vi.fn(() => query),
    neq: vi.fn(() => query),
    in: vi.fn(() => query),
    single: vi.fn(async () => ({ data: steps[0]?.data ?? null, error: steps[0]?.error ?? null })),
    then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => {
      const step = steps[index++] ?? steps.at(-1) ?? { data: null, error: null };
      return resolve({ data: step.data ?? null, error: step.error ?? null });
    },
  };
  return query;
}

function createClient(tables: Record<string, ReturnType<typeof createQuery>>) {
  return {
    from: vi.fn((table: string) => tables[table]),
  } as unknown as AdminSupabaseClient;
}

function createRpcClient(result: { data?: unknown; error?: unknown }) {
  return {
    from: vi.fn(),
    rpc: vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null })),
  } as unknown as AdminSupabaseClient & { rpc: ReturnType<typeof vi.fn> };
}

describe("getAdminDashboardData", () => {
  it("loads departments, profiles, roles, permissions, and role permission assignments", async () => {
    const tables = {
      departments: createQuery([{ id: "dept-1", name: "综合管理部", parent_id: null, manager_id: "profile-2" }]),
      profiles: createQuery([{ id: "profile-1", name: "普通员工", email: "employee@example.com", department_id: "dept-1", status: "active", profile_roles: [{ roles: { key: "employee", name: "普通员工" } }] }]),
      roles: createQuery([{ id: "role-1", key: "employee", name: "普通员工", description: "起草公文" }]),
      permissions: createQuery([{ id: "perm-1", key: "document:create", name: "创建公文", description: "起草公文" }]),
      role_permissions: createQuery([{ role_id: "role-1", permission_id: "perm-1" }]),
    };

    const result = await getAdminDashboardData(createClient(tables));

    expect(result.departments).toEqual([
      { id: "dept-1", name: "综合管理部", orgType: "department", parentId: null, managerId: "profile-2", sortOrder: 0 },
    ]);
    expect(result.positions).toEqual([]);
    expect(result.profiles[0]).toMatchObject({ id: "profile-1", roleKeys: ["employee"] });
    expect(result.roles[0]).toMatchObject({ key: "employee", permissionIds: ["perm-1"] });
    expect(result.permissions[0]).toMatchObject({ key: "document:create" });
  });
});

describe("admin mutations", () => {
  it("returns an explicit error when creating a managed user without service role client", async () => {
    const result = await createAdminManagedUser(null, createClient({}), {
      email: "new.user@example.com",
      name: "新用户",
      password: "password123",
      departmentId: "dept-1",
      roleId: "role-1",
    });

    expect(result).toEqual({ ok: false, error: "缺少 Supabase service role key，无法创建真实登录账号" });
  });

  it("creates a real auth user, profile and role assignment", async () => {
    const adminAuthClient = {
      auth: {
        admin: {
          createUser: vi.fn(async () => ({ data: { user: { id: "auth-user-1" } }, error: null })),
          deleteUser: vi.fn(async () => ({ data: null, error: null })),
        },
      },
    };
    const profiles = createQuery({ id: "auth-user-1" });
    const rpcClient = createRpcClient({});
    rpcClient.from = vi.fn((table: string) => ({ profiles })[table]);

    const result = await createAdminManagedUser(adminAuthClient, rpcClient, {
      email: " new.user@example.com ",
      name: " 新用户 ",
      password: " password123 ",
      departmentId: "dept-1",
      roleId: "role-1",
    });

    expect(adminAuthClient.auth.admin.createUser).toHaveBeenCalledWith({
      email: "new.user@example.com",
      password: "password123",
      email_confirm: true,
      user_metadata: { name: "新用户" },
    });
    expect(profiles.insert).toHaveBeenCalledWith({ id: "auth-user-1", user_id: "auth-user-1", email: "new.user@example.com", name: "新用户", department_id: "dept-1", status: "active" });
    expect(rpcClient.rpc).toHaveBeenCalledWith("admin_update_user_assignment", { profile_id: "auth-user-1", department_id: "dept-1", role_id: "role-1" });
    expect(adminAuthClient.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, profileId: "auth-user-1" });
  });

  it("deletes the auth user when profile creation fails", async () => {
    const adminAuthClient = {
      auth: {
        admin: {
          createUser: vi.fn(async () => ({ data: { user: { id: "auth-user-1" } }, error: null })),
          deleteUser: vi.fn(async () => ({ data: null, error: null })),
        },
      },
    };
    const profiles = createQuery(null, new Error("profile insert failed"));

    const result = await createAdminManagedUser(adminAuthClient, createClient({ profiles }), {
      email: "new.user@example.com",
      name: "新用户",
      password: "password123",
      departmentId: null,
      roleId: "role-1",
    });

    expect(adminAuthClient.auth.admin.deleteUser).toHaveBeenCalledWith("auth-user-1");
    expect(result).toEqual({ ok: false, error: "profile insert failed" });
  });

  it("inserts a department with trimmed input", async () => {
    const departments = createQuery({ id: "dept-2", name: "财务部", parent_id: "dept-1", manager_id: null });

    const result = await addDepartment(createClient({ departments }), { name: " 财务部 ", parentId: "dept-1" });

    expect(departments.insert).toHaveBeenCalledWith({ name: "财务部", parent_id: "dept-1" });
    expect(result).toEqual({ ok: true, departmentId: "dept-2" });
  });

  it("returns an error when department insert fails", async () => {
    const departments = createQuery(null, new Error("部门已存在"));

    const result = await addDepartment(createClient({ departments }), { name: "财务部", parentId: null });

    expect(result).toEqual({ ok: false, error: "部门已存在" });
  });

  it("updates a profile department", async () => {
    const profiles = createQuery(null);

    const result = await updateProfileDepartment(createClient({ profiles }), "profile-1", "dept-2");

    expect(profiles.update).toHaveBeenCalledWith({ department_id: "dept-2" });
    expect(profiles.eq).toHaveBeenCalledWith("id", "profile-1");
    expect(result).toEqual({ ok: true });
  });

  it("returns an error when profile department update fails", async () => {
    const profiles = createQuery(null, new Error("用户不存在"));

    const result = await updateProfileDepartment(createClient({ profiles }), "profile-1", "dept-2");

    expect(result).toEqual({ ok: false, error: "用户不存在" });
  });

  it("replaces a profile role assignment", async () => {
    const profileRoles = createQuery(null);
    const roles = createQuery({ id: "role-2" });

    const result = await updateProfileRole(createClient({ profile_roles: profileRoles, roles }), "profile-1", "role-2");

    expect(roles.select).toHaveBeenCalledWith("id");
    expect(roles.eq).toHaveBeenCalledWith("id", "role-2");
    expect(profileRoles.upsert).toHaveBeenCalledWith({ profile_id: "profile-1", role_id: "role-2" }, { onConflict: "profile_id,role_id", ignoreDuplicates: true });
    expect(profileRoles.delete).toHaveBeenCalled();
    expect(profileRoles.eq).toHaveBeenCalledWith("profile_id", "profile-1");
    expect(profileRoles.neq).toHaveBeenCalledWith("role_id", "role-2");
    expect(result).toEqual({ ok: true });
  });

  it("does not delete an existing profile role when the new role does not exist", async () => {
    const profileRoles = createQuery(null);
    const roles = createQuery(null, new Error("角色不存在"));

    const result = await updateProfileRole(createClient({ profile_roles: profileRoles, roles }), "profile-1", "missing-role");

    expect(result).toEqual({ ok: false, error: "角色不存在" });
    expect(profileRoles.delete).not.toHaveBeenCalled();
    expect(profileRoles.insert).not.toHaveBeenCalled();
  });

  it("does not delete an existing profile role when inserting the new role fails", async () => {
    const profileRoles = createStepQuery([{ data: null, error: new Error("分配失败") }]);
    const roles = createQuery({ id: "role-2" });

    const result = await updateProfileRole(createClient({ profile_roles: profileRoles, roles }), "profile-1", "role-2");

    expect(profileRoles.upsert).toHaveBeenCalledWith({ profile_id: "profile-1", role_id: "role-2" }, { onConflict: "profile_id,role_id", ignoreDuplicates: true });
    expect(profileRoles.delete).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: false, error: "分配失败" });
  });

  it("replaces role permission assignments", async () => {
    const client = createRpcClient({});

    const result = await updateRolePermissions(client, "role-1", ["perm-1", "perm-2", "perm-1"]);

    expect(client.rpc).toHaveBeenCalledOnce();
    expect(client.rpc).toHaveBeenCalledWith("admin_replace_role_permissions", { role_id: "role-1", permission_ids: ["perm-1", "perm-2"] });
    expect(client.from).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true });
  });

  it("returns an error when role permission replacement fails", async () => {
    const client = createRpcClient({ error: new Error("权限更新失败") });

    const result = await updateRolePermissions(client, "role-1", ["perm-1"]);

    expect(result).toEqual({ ok: false, error: "权限更新失败" });
    expect(client.from).not.toHaveBeenCalled();
  });

  it("validates user assignment references before mutation", async () => {
    const profiles = createQuery({ id: "profile-1" });
    const departments = createQuery({ id: "dept-1" });
    const roles = createQuery({ id: "role-1" });

    const result = await validateUserAssignment(createClient({ profiles, departments, roles }), { profileId: "profile-1", departmentId: "dept-1", roleId: "role-1" });

    expect(profiles.select).toHaveBeenCalledWith("id");
    expect(departments.eq).toHaveBeenCalledWith("id", "dept-1");
    expect(roles.eq).toHaveBeenCalledWith("id", "role-1");
    expect(result).toEqual({ ok: true });
  });

  it("allows empty user assignment department during validation", async () => {
    const profiles = createQuery({ id: "profile-1" });
    const departments = createQuery({ id: "dept-1" });
    const roles = createQuery({ id: "role-1" });

    const result = await validateUserAssignment(createClient({ profiles, departments, roles }), { profileId: "profile-1", departmentId: null, roleId: "role-1" });

    expect(departments.select).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true });
  });

  it("returns an error when user assignment references are invalid", async () => {
    const profiles = createQuery({ id: "profile-1" });
    const departments = createQuery(null, new Error("部门不存在"));
    const roles = createQuery({ id: "role-1" });

    const result = await validateUserAssignment(createClient({ profiles, departments, roles }), { profileId: "profile-1", departmentId: "missing-dept", roleId: "role-1" });

    expect(result).toEqual({ ok: false, error: "部门不存在" });
  });

  it("updates and deletes departments through transactional admin RPCs", async () => {
    const client = createRpcClient({});

    await expect(
      updateDepartment(client, {
        departmentId: "dept-2",
        name: "研发中心",
        orgType: "department",
        parentId: "dept-1",
        managerId: "profile-2",
        sortOrder: 1,
      }),
    ).resolves.toEqual({ ok: true, departmentId: "dept-2" });

    expect(client.rpc).toHaveBeenCalledWith("admin_update_department", {
      target_department_id: "dept-2",
      new_name: "研发中心",
      new_org_type: "department",
      new_parent_id: "dept-1",
      new_manager_id: "profile-2",
      new_sort_order: 1,
    });

    await expect(deleteDepartment(client, "dept-2")).resolves.toEqual({ ok: true, departmentId: "dept-2" });
    expect(client.rpc).toHaveBeenCalledWith("admin_delete_department", { target_department_id: "dept-2" });
  });

  it("adds org positions, creates custom roles, updates full user profile and resets passwords", async () => {
    const orgPositions = createQuery({ id: "pos-1" });
    await expect(
      addPosition(createClient({ org_positions: orgPositions }), {
        name: " 研发总监 ",
        departmentId: "dept-1",
        description: "负责研发中心审批",
      }),
    ).resolves.toEqual({ ok: true, positionId: "pos-1" });

    const rpcClient = createRpcClient({ data: "role-finance" });
    await expect(createCustomRole(rpcClient, { key: "Finance", name: "财务审核", description: "财务角色线" })).resolves.toEqual({
      ok: true,
      roleId: "role-finance",
    });
    expect(rpcClient.rpc).toHaveBeenCalledWith("admin_create_role", {
      role_key: "finance",
      role_name: "财务审核",
      role_description: "财务角色线",
    });

    await expect(
      updateAdminUserProfile(rpcClient, {
        profileId: "profile-1",
        name: "张三",
        departmentId: "dept-1",
        directManagerId: "profile-2",
        status: "disabled",
        roleId: "role-1",
        positionIds: ["pos-1", "pos-1"],
      }),
    ).resolves.toEqual({ ok: true, profileId: "profile-1" });
    expect(rpcClient.rpc).toHaveBeenCalledWith("admin_update_user_profile", {
      target_profile_id: "profile-1",
      new_name: "张三",
      new_department_id: "dept-1",
      new_direct_manager_id: "profile-2",
      new_status: "disabled",
      new_role_id: "role-1",
      new_position_ids: ["pos-1"],
    });

    const updateUserById = vi.fn(async () => ({ data: {}, error: null }));
    const authClient = {
      auth: { admin: { createUser: vi.fn(), deleteUser: vi.fn(), updateUserById } },
    };
    const profiles = createQuery({ user_id: "auth-u1" });
    await expect(
      resetAdminUserPassword(authClient, createClient({ profiles }), { profileId: "profile-1", newPassword: "new-password-1" }),
    ).resolves.toEqual({ ok: true, profileId: "profile-1" });
    expect(updateUserById).toHaveBeenCalledWith("auth-u1", { password: "new-password-1" });
  });
});
