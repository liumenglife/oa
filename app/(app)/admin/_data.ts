import { notFound, redirect } from "next/navigation";
import { getAdminDashboardData } from "@/lib/admin";
import { getCurrentSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function loadAdminPageData() {
  const session = await getCurrentSession();
  if (!session.user) {
    redirect("/login");
  }
  if (session.user.role !== "admin") {
    notFound();
  }

  return {
    session,
    data: await getAdminDashboardData(await createSupabaseServerClient()),
  };
}
