import { redirect } from "next/navigation";
import { AdminShell, loadAdminPageData } from "../_lib";
import { createManagedUserAction, updateUserAssignmentAction } from "@/lib/admin-actions";

const fallbackRoleNames: Record<string, string> = {
  employee: "普通员工",
  department_manager: "部门主管",
  manager: "部门主管",
  admin: "行政/管理员",
};

type AdminUsersPageProps = {
  searchParams?: Promise<{ error?: string; saved?: string }>;
};

export default async function AdminUsersPage({ searchParams }: AdminUsersPageProps) {
  const [{ session, data }, params] = await Promise.all([loadAdminPageData(), searchParams]);
  const roleNameByKey = new Map(data.roles.map((role) => [role.key, role.name]));

  async function updateUserAssignment(formData: FormData) {
    "use server";
    const result = await updateUserAssignmentAction(formData);
    if (!result.ok) {
      redirect(`/admin/users?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/users?saved=assigned");
  }
  async function createManagedUser(formData: FormData) {
    "use server";
    const result = await createManagedUserAction(formData);
    if (!result.ok) {
      redirect(`/admin/users?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/users?saved=created");
  }

  return (
    <AdminShell user={session.user} currentPath="/admin/users">
      <h1>用户管理</h1>
      <p className="intro">管理员可创建真实登录账号，并调整用户部门归属与角色分配。</p>
      {params?.error ? (
        <p className="form-error" role="alert">
          操作失败：{params.error}
        </p>
      ) : null}
      {params?.saved === "created" ? (
        <p className="form-success" role="status">
          新用户账号已创建。
        </p>
      ) : null}
      {params?.saved === "assigned" ? (
        <p className="form-success" role="status">
          用户部门与角色分配已保存。
        </p>
      ) : null}
      <section className="list-panel" aria-labelledby="create-user-title">
        <h2 id="create-user-title">创建用户</h2>
        <form action={createManagedUser} className="inline-admin-form">
          <input name="name" placeholder="姓名" required />
          <input name="email" type="email" placeholder="邮箱" required />
          <input name="password" type="password" placeholder="初始密码" minLength={6} required />
          <select name="departmentId" defaultValue="" aria-label="新用户部门">
            <option value="">未分配部门</option>
            {data.departments.map((department) => (
              <option key={department.id} value={department.id}>{department.name}</option>
            ))}
          </select>
          <select name="roleId" defaultValue="" aria-label="新用户角色" required>
            <option value="" disabled>选择角色</option>
            {data.roles.map((role) => (
              <option key={role.id} value={role.id}>{role.name}</option>
            ))}
          </select>
          <button type="submit">创建用户</button>
        </form>
      </section>
      <section className="list-panel" aria-labelledby="user-list-title">
        <h2 id="user-list-title">用户列表</h2>
        <ul className="item-list">
          {data.profiles.map((profile) => {
            const roleNames = profile.roleKeys.map((key) => roleNameByKey.get(key) ?? fallbackRoleNames[key] ?? key);
            return (
              <li key={profile.id}>
                <strong>{profile.name}</strong>
                <span>{profile.email}</span>
                <small>当前角色：{roleNames.join("、") || "未分配"}</small>
                <form action={updateUserAssignment} className="inline-admin-form">
                  <input type="hidden" name="profileId" value={profile.id} />
                  <select name="departmentId" defaultValue={profile.departmentId ?? ""} aria-label={`${profile.name} 部门`}>
                    <option value="">未分配部门</option>
                    {data.departments.map((department) => (
                      <option key={department.id} value={department.id}>{department.name}</option>
                    ))}
                  </select>
                  <select name="roleId" defaultValue={data.roles.find((role) => profile.roleKeys.includes(role.key))?.id ?? ""} aria-label={`${profile.name} 角色`} required>
                    <option value="" disabled>选择角色</option>
                    {data.roles.map((role) => (
                      <option key={role.id} value={role.id}>{role.name}</option>
                    ))}
                  </select>
                  <button type="submit">保存分配</button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>
    </AdminShell>
  );
}
