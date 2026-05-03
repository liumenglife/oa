import { cookies } from "next/headers";
import type { Role } from "@/lib/permissions";

export type AppSession = {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
  } | null;
};

const demoRoles = new Set<Role>(["employee", "manager", "admin"]);

export function roleFromDemoCookie(value: string | undefined): Role | null {
  return demoRoles.has(value as Role) ? (value as Role) : null;
}

export async function getDemoSession(): Promise<AppSession> {
  const cookieStore = await cookies();
  const role = roleFromDemoCookie(cookieStore.get("oa_demo_role")?.value);

  if (!role) {
    return { user: null };
  }

  return {
    user: {
      id: `demo-${role}`,
      name: role === "admin" ? "管理员" : role === "manager" ? "部门主管" : "普通员工",
      email: `${role}@oa.local`,
      role,
    },
  };
}
