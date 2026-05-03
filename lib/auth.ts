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

export async function getSession(): Promise<AppSession> {
  const cookieStore = await cookies();
  const roleCookie = cookieStore.get("oa_demo_role")?.value;
  const role = demoRoles.has(roleCookie as Role) ? (roleCookie as Role) : null;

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

export async function getCurrentRole(): Promise<Role> {
  const session = await getSession();
  return session.user?.role ?? "employee";
}
