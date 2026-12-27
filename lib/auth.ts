import { cache } from "react";
import { ALL_PERMISSIONS, type Role } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigError } from "@/lib/supabase/config";

export type AppSession = {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    permissions?: string[];
  } | null;
};

const demoRoles = new Set<Role>(["employee", "manager", "admin"]);

type SupabaseUser = {
  id: string;
  email?: string;
};

type RolePermissionEmbed = {
  permissions?: { key?: string } | { key?: string }[] | null;
};

type RoleEmbed = {
  key?: string;
  role_permissions?: RolePermissionEmbed[] | null;
};

type ProfileRoleRow = {
  roles?: RoleEmbed | RoleEmbed[] | null;
};

type ProfileWithRoles = {
  id: string;
  name: string;
  email: string;
  status?: "active" | "disabled";
  profile_roles?: ProfileRoleRow[] | null;
};

type ProfileLookupResult = { data: ProfileWithRoles | null; error: unknown };
type ProfileLoader = (userId: string) => Promise<ProfileLookupResult>;

export function roleFromDemoCookie(value: string | undefined): Role | null {
  return demoRoles.has(value as Role) ? (value as Role) : null;
}

export function mapProfileRoleToAppRole(roleKey: string | undefined): Role | null {
  if (roleKey === "department_manager") {
    return "manager";
  }

  return roleFromDemoCookie(roleKey);
}

function roleEmbedsFromProfileRole(row: ProfileRoleRow): RoleEmbed[] {
  if (!row.roles) {
    return [];
  }
  return Array.isArray(row.roles) ? row.roles : [row.roles];
}

function roleKeyFromProfileRole(row: ProfileRoleRow) {
  return roleEmbedsFromProfileRole(row)[0]?.key;
}

function extractPermissionKeys(
  profileRoles: ProfileRoleRow[] | null | undefined,
  role: Role,
): string[] | undefined {
  let hasExplicitPermissionData = false;
  const permissionSet = new Set<string>();

  for (const row of profileRoles ?? []) {
    for (const roleEmbed of roleEmbedsFromProfileRole(row)) {
      if (Array.isArray(roleEmbed.role_permissions)) {
        hasExplicitPermissionData = true;
        for (const rp of roleEmbed.role_permissions) {
          const perms = rp.permissions
            ? Array.isArray(rp.permissions)
              ? rp.permissions
              : [rp.permissions]
            : [];
          for (const perm of perms) {
            if (typeof perm?.key === "string" && perm.key.trim().length > 0) {
              permissionSet.add(perm.key.trim());
            }
          }
        }
      }
    }
  }

  if (!hasExplicitPermissionData) {
    return undefined;
  }

  if (role === "admin") {
    for (const key of ALL_PERMISSIONS) {
      permissionSet.add(key);
    }
  }

  return Array.from(permissionSet).sort();
}

function firstAppRole(profileRoles: ProfileRoleRow[] | null | undefined): Role | null {
  const keys = (profileRoles ?? [])
    .map(roleKeyFromProfileRole)
    .filter((key): key is string => typeof key === "string" && key.trim().length > 0);

  if (keys.length === 0) {
    return null;
  }

  if (keys.includes("admin")) {
    return "admin";
  }
  if (keys.includes("department_manager") || keys.includes("manager")) {
    return "manager";
  }

  for (const key of keys) {
    const mapped = mapProfileRoleToAppRole(key);
    if (mapped) {
      return mapped;
    }
  }

  return "employee";
}

function logProfileLookupFailure(details: Record<string, string>) {
  console.warn("auth.profile_lookup_failed", details);
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }

  return "unknown_error";
}

export async function resolveSessionFromSupabaseUser(
  user: SupabaseUser | null,
  loadProfile: ProfileLoader,
): Promise<AppSession> {
  if (!user) {
    return { user: null };
  }

  const { data: profile, error } = await loadProfile(user.id);

  const role = firstAppRole(profile?.profile_roles);
  if (error) {
    logProfileLookupFailure({
      reason: "query_error",
      message: errorMessage(error),
      userId: user.id,
    });
    return { user: null };
  }

  if (!profile) {
    logProfileLookupFailure({
      reason: "missing_profile",
      userId: user.id,
    });
    return { user: null };
  }

  if (profile.status === "disabled") {
    logProfileLookupFailure({
      reason: "account_disabled",
      userId: user.id,
    });
    return { user: null };
  }

  if (!role) {
    logProfileLookupFailure({
      reason: "missing_role",
      userId: user.id,
    });
    return { user: null };
  }

  const permissions = extractPermissionKeys(profile.profile_roles, role);

  return {
    user: {
      id: profile.id,
      name: profile.name,
      email: profile.email || user.email || "",
      role,
      ...(permissions ? { permissions } : {}),
    },
  };
}

const loadCurrentSession = cache(async (): Promise<AppSession> => {
  let supabase;

  try {
    supabase = await createSupabaseServerClient();
  } catch (error) {
    if (isSupabaseConfigError(error)) {
      return { user: null };
    }

    throw error;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const session = await resolveSessionFromSupabaseUser(user, async (userId) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id,name,email,status,profile_roles(roles(key,role_permissions(permissions(key))))")
      .eq("user_id", userId)
      .maybeSingle();

    return { data, error };
  });

  return session;
});

export async function getCurrentSession(): Promise<AppSession> {
  return loadCurrentSession();
}
