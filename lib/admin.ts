import type { OrgNodeType } from "@/lib/org-tree";

export type AdminDepartment = {
  id: string;
  name: string;
  orgType: OrgNodeType;
  parentId: string | null;
  managerId: string | null;
  sortOrder: number;
};

export type AdminPosition = {
  id: string;
  name: string;
  departmentId: string;
  parentPositionId: string | null;
  description: string;
};

export type AdminProfile = {
  id: string;
  name: string;
  email: string;
  departmentId: string | null;
  directManagerId: string | null;
  status: "active" | "disabled";
  roleKeys: string[];
  positionIds: string[];
};

export type AdminPermission = {
  id: string;
  key: string;
  name: string;
  description: string | null;
};

export type AdminRole = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  permissionIds: string[];
};

export type AdminDashboardData = {
  departments: AdminDepartment[];
  positions: AdminPosition[];
  profiles: AdminProfile[];
  roles: AdminRole[];
  permissions: AdminPermission[];
};

export type AdminMutationResult =
  | { ok: true; departmentId?: string; profileId?: string; positionId?: string; roleId?: string }
  | { ok: false; error: string };

type QueryResult<T> = PromiseLike<{ data: T | null; error: unknown }>;
type ThenableQuery = QueryResult<unknown>;

type AdminQuery = {
  select: (columns?: string) => AdminQuery;
  order: (column: string, options?: { ascending?: boolean }) => AdminQuery;
  insert: (values: unknown) => AdminQuery;
  upsert: (values: unknown, options?: { onConflict?: string; ignoreDuplicates?: boolean }) => AdminQuery;
  update: (values: unknown) => AdminQuery;
  delete: () => AdminQuery;
  eq: (column: string, value: string) => AdminQuery;
  in: (column: string, values: string[]) => AdminQuery;
  neq: (column: string, value: string) => AdminQuery;
  single: () => Promise<{ data: unknown; error: unknown }>;
} & QueryResult<unknown>;

export type AdminSupabaseClient = {
  from: (table: string) => unknown;
  rpc?: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

export type AdminAuthClient = {
  auth: {
    admin: {
      createUser: (input: {
        email: string;
        password: string;
        email_confirm: boolean;
        user_metadata: { name: string };
      }) => PromiseLike<{ data: { user: { id: string } | null } | null; error: unknown }>;
      deleteUser: (userId: string) => PromiseLike<{ data: unknown; error: unknown }>;
      updateUserById?: (
        userId: string,
        attributes: { password?: string; user_metadata?: Record<string, unknown> },
      ) => PromiseLike<{ data: unknown; error: unknown }>;
    };
  };
};

type DepartmentRow = {
  id: string;
  name: string;
  org_type?: OrgNodeType | null;
  parent_id: string | null;
  manager_id: string | null;
  sort_order?: number | null;
};

type PositionRow = {
  id: string;
  name: string;
  department_id: string;
  parent_position_id: string | null;
  description?: string | null;
};

type ProfileRoleRow = {
  roles?: { key?: string; name?: string } | { key?: string; name?: string }[] | null;
};

type ProfilePositionRow = {
  position_id?: string | null;
};

type ProfileRow = {
  id: string;
  name: string;
  email: string;
  department_id: string | null;
  direct_manager_id?: string | null;
  status: "active" | "disabled";
  profile_roles?: ProfileRoleRow[] | null;
  profile_positions?: ProfilePositionRow[] | null;
};

type RoleRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
};

type PermissionRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
};

type RolePermissionRow = {
  role_id: string;
  permission_id: string;
};

function errorMessage(error: unknown) {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error && typeof error.message === "string"
        ? error.message
        : "";
  if (!raw) {
    return "数据库操作失败";
  }
  const lower = raw.toLowerCase();
  if (lower.includes("already been registered") || lower.includes("already exists") && lower.includes("email")) {
    return "该邮箱已被注册，请更换其他邮箱";
  }
  if (lower.includes("duplicate key") && lower.includes("org_positions")) {
    return "同一组织下已存在同名岗位";
  }
  if (lower.includes("duplicate key") && lower.includes("departments")) {
    return "同一上级下已存在同名组织节点";
  }
  if (lower.includes("password should be at least")) {
    return "密码长度不能少于 6 位";
  }
  return raw;
}

function roleKey(row: ProfileRoleRow) {
  const roles = row.roles;
  const role = Array.isArray(roles) ? roles[0] : roles;
  return role?.key;
}

function adminQuery(value: unknown) {
  return value as AdminQuery;
}

async function readTable<T>(query: ThenableQuery | undefined) {
  if (!query) {
    return [] as T[];
  }
  const { data, error } = (await query) as { data: T[] | null; error: unknown };
  if (error) {
    throw new Error(errorMessage(error));
  }
  return data ?? [];
}

export async function getAdminDashboardData(client: AdminSupabaseClient): Promise<AdminDashboardData> {
  const positionsFrom = client.from("org_positions");
  const [departmentRows, positionRows, profileRows, roleRows, permissionRows, rolePermissionRows] = await Promise.all([
    readTable<DepartmentRow>(
      adminQuery(client.from("departments")).select("id,name,org_type,parent_id,manager_id,sort_order").order("sort_order").order("name"),
    ),
    positionsFrom
      ? readTable<PositionRow>(
          adminQuery(positionsFrom).select("id,name,department_id,parent_position_id,description").order("name"),
        )
      : Promise.resolve([] as PositionRow[]),
    readTable<ProfileRow>(
      adminQuery(client.from("profiles"))
        .select("id,name,email,department_id,direct_manager_id,status,profile_roles(roles(key,name)),profile_positions(position_id)")
        .order("name"),
    ),
    readTable<RoleRow>(adminQuery(client.from("roles")).select("id,key,name,description").order("name")),
    readTable<PermissionRow>(adminQuery(client.from("permissions")).select("id,key,name,description").order("key")),
    readTable<RolePermissionRow>(adminQuery(client.from("role_permissions")).select("role_id,permission_id")),
  ]);

  const permissionIdsByRole = new Map<string, string[]>();
  for (const row of rolePermissionRows) {
    permissionIdsByRole.set(row.role_id, [...(permissionIdsByRole.get(row.role_id) ?? []), row.permission_id]);
  }

  return {
    departments: departmentRows.map((row) => ({
      id: row.id,
      name: row.name,
      orgType: row.org_type === "company" ? "company" : "department",
      parentId: row.parent_id,
      managerId: row.manager_id,
      sortOrder: typeof row.sort_order === "number" ? row.sort_order : 0,
    })),
    positions: positionRows.map((row) => ({
      id: row.id,
      name: row.name,
      departmentId: row.department_id,
      parentPositionId: row.parent_position_id,
      description: row.description ?? "",
    })),
    profiles: profileRows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      departmentId: row.department_id,
      directManagerId: row.direct_manager_id ?? null,
      status: row.status,
      roleKeys: (row.profile_roles ?? []).map(roleKey).filter((key): key is string => Boolean(key)),
      positionIds: (row.profile_positions ?? [])
        .map((item) => item.position_id)
        .filter((pid): pid is string => typeof pid === "string" && pid.length > 0),
    })),
    roles: roleRows.map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      permissionIds: permissionIdsByRole.get(row.id) ?? [],
    })),
    permissions: permissionRows.map((row) => ({ id: row.id, key: row.key, name: row.name, description: row.description })),
  };
}

export async function addDepartment(
  client: AdminSupabaseClient,
  input: { name: string; orgType?: OrgNodeType; parentId?: string | null; managerId?: string | null; sortOrder?: number },
): Promise<AdminMutationResult> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "部门名称不能为空" };
  }

  const payload: Record<string, unknown> = { name };
  if (input.orgType) {
    payload.org_type = input.orgType;
  }
  if (input.parentId) {
    payload.parent_id = input.parentId;
  }
  if (input.managerId) {
    payload.manager_id = input.managerId;
  }
  if (typeof input.sortOrder === "number" && Number.isFinite(input.sortOrder)) {
    payload.sort_order = input.sortOrder;
  }
  const { data, error } = await adminQuery(client.from("departments")).insert(payload).select("id").single();
  if (error) {
    return { ok: false, error: errorMessage(error) };
  }

  return { ok: true, departmentId: typeof data === "object" && data && "id" in data && typeof data.id === "string" ? data.id : undefined };
}

export async function updateDepartment(
  client: AdminSupabaseClient,
  input: {
    departmentId: string;
    name: string;
    orgType: OrgNodeType;
    parentId: string | null;
    managerId: string | null;
    sortOrder?: number;
  },
): Promise<AdminMutationResult> {
  const name = input.name.trim();
  if (!input.departmentId || !name) {
    return { ok: false, error: "组织节点和名称不能为空" };
  }

  const result = await client.rpc?.("admin_update_department", {
    target_department_id: input.departmentId,
    new_name: name,
    new_org_type: input.orgType,
    new_parent_id: input.parentId || null,
    new_manager_id: input.managerId || null,
    new_sort_order: typeof input.sortOrder === "number" && Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
  });

  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }

  return result.error ? { ok: false, error: errorMessage(result.error) } : { ok: true, departmentId: input.departmentId };
}

export async function deleteDepartment(client: AdminSupabaseClient, departmentId: string): Promise<AdminMutationResult> {
  if (!departmentId) {
    return { ok: false, error: "组织节点不能为空" };
  }

  const result = await client.rpc?.("admin_delete_department", {
    target_department_id: departmentId,
  });

  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }

  return result.error ? { ok: false, error: errorMessage(result.error) } : { ok: true, departmentId };
}

export async function updateDepartmentManager(
  client: AdminSupabaseClient,
  input: { departmentId: string; managerId: string | null },
): Promise<AdminMutationResult> {
  if (!input.departmentId) {
    return { ok: false, error: "部门不能为空" };
  }

  const { error } = (await adminQuery(client.from("departments"))
    .update({ manager_id: input.managerId || null })
    .eq("id", input.departmentId)) as { error: unknown };
  return error ? { ok: false, error: errorMessage(error) } : { ok: true, departmentId: input.departmentId };
}

export async function addPosition(
  client: AdminSupabaseClient,
  input: { name: string; departmentId: string; parentPositionId?: string | null; description?: string },
): Promise<AdminMutationResult> {
  const name = input.name.trim();
  if (!name || !input.departmentId) {
    return { ok: false, error: "岗位名称和所属组织不能为空" };
  }

  const payload: Record<string, unknown> = {
    name,
    department_id: input.departmentId,
    description: (input.description ?? "").trim(),
  };
  if (input.parentPositionId) {
    payload.parent_position_id = input.parentPositionId;
  }

  const { data, error } = await adminQuery(client.from("org_positions")).insert(payload).select("id").single();
  if (error) {
    return { ok: false, error: errorMessage(error) };
  }

  return { ok: true, positionId: typeof data === "object" && data && "id" in data && typeof data.id === "string" ? data.id : undefined };
}

export async function deletePosition(client: AdminSupabaseClient, positionId: string): Promise<AdminMutationResult> {
  if (!positionId) {
    return { ok: false, error: "岗位不能为空" };
  }

  const { error } = (await adminQuery(client.from("org_positions")).delete().eq("id", positionId)) as { error: unknown };
  return error ? { ok: false, error: errorMessage(error) } : { ok: true, positionId };
}

export async function createAdminManagedUser(
  authClient: AdminAuthClient | null,
  dbClient: AdminSupabaseClient,
  input: {
    email: string;
    name: string;
    password: string;
    departmentId: string | null;
    directManagerId?: string | null;
    roleId: string;
    positionIds?: string[];
  },
): Promise<AdminMutationResult> {
  if (!authClient) {
    return { ok: false, error: "缺少 Supabase service role key，无法创建真实登录账号" };
  }

  const email = input.email.trim();
  const name = input.name.trim();
  const password = input.password.trim();
  const created = await authClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  });
  if (created.error || !created.data?.user?.id) {
    return { ok: false, error: errorMessage(created.error) };
  }

  const profileId = created.data.user.id;
  const profilePayload: Record<string, unknown> = {
    id: profileId,
    user_id: profileId,
    email,
    name,
    department_id: input.departmentId,
    status: "active",
  };
  if (input.directManagerId) {
    profilePayload.direct_manager_id = input.directManagerId;
  }

  const profileResult = await adminQuery(dbClient.from("profiles")).insert(profilePayload).select("id").single();
  if (profileResult.error) {
    await authClient.auth.admin.deleteUser(profileId);
    return { ok: false, error: errorMessage(profileResult.error) };
  }

  const assignmentResult = await updateUserAssignment(dbClient, { profileId, departmentId: input.departmentId, roleId: input.roleId });
  if (!assignmentResult.ok) {
    await authClient.auth.admin.deleteUser(profileId);
    return assignmentResult;
  }

  const uniquePositions = [...new Set((input.positionIds ?? []).filter(Boolean))];
  if (uniquePositions.length > 0) {
    const positionResult = (await adminQuery(dbClient.from("profile_positions")).insert(
      uniquePositions.map((positionId) => ({ profile_id: profileId, position_id: positionId })),
    )) as { error: unknown };
    if (positionResult.error) {
      await authClient.auth.admin.deleteUser(profileId);
      return { ok: false, error: errorMessage(positionResult.error) };
    }
  }

  return { ok: true, profileId };
}

export async function updateAdminUserProfile(
  client: AdminSupabaseClient,
  input: {
    profileId: string;
    name: string;
    departmentId: string | null;
    directManagerId: string | null;
    status: "active" | "disabled";
    roleId: string;
    positionIds: string[];
  },
): Promise<AdminMutationResult> {
  const name = input.name.trim();
  if (!input.profileId || !name || !input.roleId) {
    return { ok: false, error: "用户姓名和角色不能为空" };
  }

  const result = await client.rpc?.("admin_update_user_profile", {
    target_profile_id: input.profileId,
    new_name: name,
    new_department_id: input.departmentId || null,
    new_direct_manager_id: input.directManagerId || null,
    new_status: input.status,
    new_role_id: input.roleId,
    new_position_ids: [...new Set(input.positionIds.filter(Boolean))],
  });

  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }

  return result.error ? { ok: false, error: errorMessage(result.error) } : { ok: true, profileId: input.profileId };
}

export async function resetAdminUserPassword(
  authClient: AdminAuthClient | null,
  dbClient: AdminSupabaseClient,
  input: { profileId: string; newPassword: string },
): Promise<AdminMutationResult> {
  if (!authClient?.auth.admin.updateUserById) {
    return { ok: false, error: "缺少 Supabase service role key，无法重置用户密码" };
  }

  const password = input.newPassword.trim();
  if (!input.profileId || password.length < 6) {
    return { ok: false, error: "新密码长度不能少于 6 位" };
  }

  const profileResult = await adminQuery(dbClient.from("profiles")).select("user_id").eq("id", input.profileId).single();
  if (profileResult.error) {
    return { ok: false, error: errorMessage(profileResult.error) };
  }

  const userId =
    typeof profileResult.data === "object" &&
    profileResult.data &&
    "user_id" in profileResult.data &&
    typeof profileResult.data.user_id === "string"
      ? profileResult.data.user_id
      : "";
  if (!userId) {
    return { ok: false, error: "未找到关联的认证账号" };
  }

  const updated = await authClient.auth.admin.updateUserById(userId, { password });
  if (updated.error) {
    return { ok: false, error: errorMessage(updated.error) };
  }

  return { ok: true, profileId: input.profileId };
}

export async function createCustomRole(
  client: AdminSupabaseClient,
  input: { key: string; name: string; description?: string },
): Promise<AdminMutationResult> {
  const key = input.key.trim().toLowerCase();
  const name = input.name.trim();
  if (!key || !name) {
    return { ok: false, error: "角色标识和角色名称不能为空" };
  }

  const result = await client.rpc?.("admin_create_role", {
    role_key: key,
    role_name: name,
    role_description: (input.description ?? "").trim(),
  });

  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }

  if (result.error) {
    return { ok: false, error: errorMessage(result.error) };
  }

  return { ok: true, roleId: typeof result.data === "string" ? result.data : undefined };
}

export async function deleteCustomRole(
  client: AdminSupabaseClient,
  roleId: string,
): Promise<AdminMutationResult> {
  const targetRoleId = roleId.trim();
  if (!targetRoleId) {
    return { ok: false, error: "角色不能为空" };
  }

  const result = await client.rpc?.("admin_delete_role", {
    target_role_id: targetRoleId,
  });

  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }

  if (result.error) {
    return { ok: false, error: errorMessage(result.error) };
  }

  return { ok: true, roleId: targetRoleId };
}

export async function updateProfileDepartment(client: AdminSupabaseClient, profileId: string, departmentId: string): Promise<AdminMutationResult> {
  const { error } = (await adminQuery(client.from("profiles")).update({ department_id: departmentId || null }).eq("id", profileId)) as { error: unknown };
  return error ? { ok: false, error: errorMessage(error) } : { ok: true };
}

export async function validateUserAssignment(
  client: AdminSupabaseClient,
  input: { profileId: string; departmentId: string | null; roleId: string },
): Promise<AdminMutationResult> {
  const profileResult = await adminQuery(client.from("profiles")).select("id").eq("id", input.profileId).single();
  if (profileResult.error) {
    return { ok: false, error: errorMessage(profileResult.error) };
  }

  if (input.departmentId) {
    const departmentResult = await adminQuery(client.from("departments")).select("id").eq("id", input.departmentId).single();
    if (departmentResult.error) {
      return { ok: false, error: errorMessage(departmentResult.error) };
    }
  }

  const roleResult = await adminQuery(client.from("roles")).select("id").eq("id", input.roleId).single();
  if (roleResult.error) {
    return { ok: false, error: errorMessage(roleResult.error) };
  }

  return { ok: true };
}

export async function updateUserAssignment(
  client: AdminSupabaseClient,
  input: { profileId: string; departmentId: string | null; roleId: string },
): Promise<AdminMutationResult> {
  const result = await client.rpc?.("admin_update_user_assignment", {
    profile_id: input.profileId,
    department_id: input.departmentId,
    role_id: input.roleId,
  });

  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }

  return result.error ? { ok: false, error: errorMessage(result.error) } : { ok: true };
}

export async function updateProfileRole(client: AdminSupabaseClient, profileId: string, roleId: string): Promise<AdminMutationResult> {
  const roleResult = await adminQuery(client.from("roles")).select("id").eq("id", roleId).single();
  if (roleResult.error) {
    return { ok: false, error: errorMessage(roleResult.error) };
  }

  const upsertResult = (await adminQuery(client.from("profile_roles")).upsert(
    { profile_id: profileId, role_id: roleId },
    { onConflict: "profile_id,role_id", ignoreDuplicates: true },
  )) as { error: unknown };
  if (upsertResult.error) {
    return { ok: false, error: errorMessage(upsertResult.error) };
  }

  const deleteResult = (await adminQuery(client.from("profile_roles")).delete().eq("profile_id", profileId).neq("role_id", roleId)) as { error: unknown };
  if (deleteResult.error) {
    return { ok: false, error: errorMessage(deleteResult.error) };
  }

  return { ok: true };
}

export async function updateRolePermissions(client: AdminSupabaseClient, roleId: string, permissionIds: string[]): Promise<AdminMutationResult> {
  const uniquePermissionIds = [...new Set(permissionIds)];
  const result = await client.rpc?.("admin_replace_role_permissions", { role_id: roleId, permission_ids: uniquePermissionIds });
  if (!result) {
    return { ok: false, error: "数据库操作失败" };
  }

  return result.error ? { ok: false, error: errorMessage(result.error) } : { ok: true };
}
