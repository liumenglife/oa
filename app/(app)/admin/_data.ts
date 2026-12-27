import { notFound, redirect } from "next/navigation";
import { getAdminDashboardData } from "@/lib/admin";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission, type PermissionKey } from "@/lib/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function loadAdminPageData(requiredPermission?: PermissionKey) {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  const allowed = requiredPermission
    ? hasPermission(session.user, requiredPermission)
    : session.user.role === "admin";

  if (!allowed) {
    notFound();
  }

  return {
    session,
    data: await getAdminDashboardData(await createSupabaseServerClient()),
  };
}
