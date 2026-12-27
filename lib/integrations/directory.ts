import type { OrgDirectorySnapshot } from "@/lib/bpm/types";
import type { ServiceSupabaseLike } from "@/lib/integrations/auth";

type QueryLike = {
  select: (columns?: string) => QueryLike;
  order: (col: string, opts?: { ascending?: boolean }) => QueryLike;
} & PromiseLike<{ data: unknown; error: unknown }>;

/**
 * 供开放 API 服务端（service_role）读取完整组织架构目录快照，用于 BPM 动态寻人与自由流解析。
 */
export async function loadOrgDirectoryAsService(
  serviceClient: ServiceSupabaseLike,
): Promise<OrgDirectorySnapshot> {
  const from = (table: string) => serviceClient.from(table) as QueryLike;

  const [deptRes, posRes, profRes, ppRes, prRes, roleRes] = await Promise.all([
    from("departments")
      .select("id,name,parent_id,manager_id,org_type,sort_order")
      .order("sort_order", { ascending: true }),
    from("org_positions").select("id,department_id,name,parent_position_id,description"),
    from("profiles").select("id,name,email,department_id,direct_manager_id,status"),
    from("profile_positions").select("profile_id,position_id"),
    from("profile_roles").select("profile_id,roles(key)"),
    from("roles").select("id,key,name,description"),
  ]);

  const posByProfile = new Map<string, string[]>();
  for (const row of (ppRes.data as Array<{ profile_id: string; position_id: string }> | null) ?? []) {
    const list = posByProfile.get(row.profile_id) ?? [];
    list.push(row.position_id);
    posByProfile.set(row.profile_id, list);
  }

  const rolesByProfile = new Map<string, string[]>();
  for (const row of
    (prRes.data as Array<{
      profile_id: string;
      roles?: { key?: string } | Array<{ key?: string }> | null;
    }> | null) ?? []) {
    const roleObj = Array.isArray(row.roles) ? row.roles[0] : row.roles;
    if (roleObj?.key) {
      const list = rolesByProfile.get(row.profile_id) ?? [];
      list.push(roleObj.key);
      rolesByProfile.set(row.profile_id, list);
    }
  }

  return {
    departments: (
      (deptRes.data as Array<{
        id: string;
        name: string;
        parent_id: string | null;
        manager_id: string | null;
        org_type?: string | null;
        sort_order?: number | null;
      }> | null) ?? []
    ).map((d) => ({
      id: d.id,
      name: d.name,
      parentId: d.parent_id,
      managerId: d.manager_id,
      orgType: d.org_type === "company" ? "company" : "department",
      sortOrder: typeof d.sort_order === "number" ? d.sort_order : 0,
    })),
    positions: (
      (posRes.data as Array<{
        id: string;
        department_id: string;
        name: string;
        parent_position_id?: string | null;
        description?: string | null;
      }> | null) ?? []
    ).map((p) => ({
      id: p.id,
      departmentId: p.department_id,
      name: p.name,
      parentPositionId: p.parent_position_id ?? null,
      description: p.description ?? "",
    })),
    profiles: (
      (profRes.data as Array<{
        id: string;
        name: string;
        email: string;
        department_id: string | null;
        direct_manager_id: string | null;
        status?: string;
      }> | null) ?? []
    )
      .filter((p) => p.status !== "disabled")
      .map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        departmentId: p.department_id,
        directManagerId: p.direct_manager_id,
        roleKeys: rolesByProfile.get(p.id) ?? [],
        positionIds: posByProfile.get(p.id) ?? [],
      })),
    roles: (
      (roleRes.data as Array<{ id: string; key: string; name: string; description?: string | null }> | null) ?? []
    ).map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description ?? null,
    })),
  };
}
