export type AdminDepartment = {
  id: string;
  name: string;
  parentId: string | null;
  managerId: string | null;
};

export type AdminProfile = {
  id: string;
  name: string;
  email: string;
  departmentId: string | null;
  status: "active" | "disabled";
  roleKeys: string[];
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
  profiles: AdminProfile[];
  roles: AdminRole[];
  permissions: AdminPermission[];
};

export type AdminMutationResult = { ok: true; departmentId?: string; profileId?: string } | { ok: false; error: string };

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
      createUser: (input: { email: string; password: string; email_confirm: boolean; user_metadata: { name: string } }) => PromiseLike<{ data: { user: { id: string } | null } | null; error: unknown }>;
      deleteUser: (userId: string) => PromiseLike<{ data: unknown; error: unknown }>;
    };
  };
};

type DepartmentRow = {
  id: string;
  name: string;
  parent_id: string | null;
  manager_id: string | null;
};

type ProfileRoleRow = {
  roles?: { key?: string; name?: string } | { key?: string; name?: string }[] | null;
};

type ProfileRow = {
  id: string;
  name: string;
  email: string;
  department_id: string | null;
  status: "active" | "disabled";
  profile_roles?: ProfileRoleRow[] | null;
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
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "数据库操作失败";
}

function roleKey(row: ProfileRoleRow) {
  const roles = row.roles;
  const role = Array.isArray(roles) ? roles[0] : roles;
  return role?.key;
}

function adminQuery(value: unknown) {
  return value as AdminQuery;
}

async function readTable<T>(query: ThenableQuery) {
  const { data, error } = (await query) as { data: T[] | null; error: unknown };
  if (error) {
    throw new Error(errorMessage(error));
  }
  return data ?? [];
}

export async function getAdminDashboardData(client: AdminSupabaseClient): Promise<AdminDashboardData> {
  const [departmentRows, profileRows, roleRows, permissionRows, rolePermissionRows] = await Promise.all([
    readTable<DepartmentRow>(adminQuery(client.from("departments")).select("id,name,parent_id,manager_id").order("name")),
    readTable<ProfileRow>(adminQuery(client.from("profiles")).select("id,name,email,department_id,status,profile_roles(roles(key,name))").order("name")),
    readTable<RoleRow>(adminQuery(client.from("roles")).select("id,key,name,description").order("name")),
    readTable<PermissionRow>(adminQuery(client.from("permissions")).select("id,key,name,description").order("key")),
    readTable<RolePermissionRow>(adminQuery(client.from("role_permissions")).select("role_id,permission_id")),
  ]);

  const permissionIdsByRole = new Map<string, string[]>();
  for (const row of rolePermissionRows) {
    permissionIdsByRole.set(row.role_id, [...(permissionIdsByRole.get(row.role_id) ?? []), row.permission_id]);
  }

  return {
    departments: departmentRows.map((row) => ({ id: row.id, name: row.name, parentId: row.parent_id, managerId: row.manager_id })),
    profiles: profileRows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      departmentId: row.department_id,
      status: row.status,
      roleKeys: (row.profile_roles ?? []).map(roleKey).filter((key): key is string => Boolean(key)),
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
  input: { name: string; parentId?: string | null; managerId?: string | null },
): Promise<AdminMutationResult> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "部门名称不能为空" };
  }

  const payload: Record<string, unknown> = { name };
  if (input.parentId) {
    payload.parent_id = input.parentId;
  }
  if (input.managerId) {
    payload.manager_id = input.managerId;
  }
  const { data, error } = await adminQuery(client.from("departments")).insert(payload).select("id").single();
  if (error) {
    return { ok: false, error: errorMessage(error) };
  }

  return { ok: true, departmentId: typeof data === "object" && data && "id" in data && typeof data.id === "string" ? data.id : undefined };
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

export async function createAdminManagedUser(
  authClient: AdminAuthClient | null,
  dbClient: AdminSupabaseClient,
  input: { email: string; name: string; password: string; departmentId: string | null; roleId: string },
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
  const profileResult = await adminQuery(dbClient.from("profiles"))
    .insert({ id: profileId, user_id: profileId, email, name, department_id: input.departmentId, status: "active" })
    .select("id")
    .single();
  if (profileResult.error) {
    await authClient.auth.admin.deleteUser(profileId);
    return { ok: false, error: errorMessage(profileResult.error) };
  }

  const assignmentResult = await updateUserAssignment(dbClient, { profileId, departmentId: input.departmentId, roleId: input.roleId });
  if (!assignmentResult.ok) {
    await authClient.auth.admin.deleteUser(profileId);
    return assignmentResult;
  }

  return { ok: true, profileId };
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
