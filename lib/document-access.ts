import { redirect } from "next/navigation";
import type { AppSession } from "@/lib/auth";

export function requireAuthenticatedRole(session: AppSession) {
  if (!session.user) {
    redirect("/login");
  }

  return session.user.role;
}
