import { redirect } from "next/navigation";
import { AdminUsersManager } from "@/components/admin-users-manager";
import { AdminShell, loadAdminPageData } from "../_lib";
import {
  createManagedUserAction,
  resetAdminUserPasswordAction,
  updateAdminUserProfileAction,
} from "@/lib/admin-actions";

type AdminUsersPageProps = {
  searchParams?: Promise<{ error?: string; saved?: string }>;
};

const savedMessages: Record<string, string> = {
  created: "新用户账号已创建。",
  updated: "用户档案与权限分配已保存。",
  password_reset: "用户登录密码已重置。",
};

export default async function AdminUsersPage({ searchParams }: AdminUsersPageProps) {
  const [{ session, data }, params] = await Promise.all([loadAdminPageData("admin:manage_users"), searchParams]);

  async function createUser(formData: FormData) {
    "use server";
    const result = await createManagedUserAction(formData);
    if (!result.ok) {
      redirect(`/admin/users?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/users?saved=created");
  }

  async function updateUserProfile(formData: FormData) {
    "use server";
    const result = await updateAdminUserProfileAction(formData);
    if (!result.ok) {
      redirect(`/admin/users?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/users?saved=updated");
  }

  async function resetUserPassword(formData: FormData) {
    "use server";
    const result = await resetAdminUserPasswordAction(formData);
    if (!result.ok) {
      redirect(`/admin/users?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/users?saved=password_reset");
  }

  const savedNotice = params?.saved ? savedMessages[params.saved] : null;

  return (
    <AdminShell user={session.user} currentPath="/admin/users">
      <h1>用户管理</h1>
      <p className="intro">
        管理员可创建真实登录账号，维护所属组织、岗位、直属领导汇报线、业务角色、启停状态与密码重置。
      </p>
      {params?.error ? (
        <p className="form-error" role="alert">
          操作失败：{params.error}
        </p>
      ) : null}
      {savedNotice ? (
        <p className="form-success" role="status">
          {savedNotice}
        </p>
      ) : null}
      <AdminUsersManager
        currentProfileId={session.user?.id ?? ""}
        departments={data.departments}
        positions={data.positions}
        profiles={data.profiles}
        roles={data.roles}
        actions={{
          createUser,
          updateUserProfile,
          resetUserPassword,
        }}
      />
    </AdminShell>
  );
}
