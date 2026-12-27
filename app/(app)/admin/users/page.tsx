import { AdminShell, loadAdminPageData } from "../_lib";
import { createManagedUserAction, updateUserAssignmentAction } from "@/lib/admin-actions";

export default async function AdminUsersPage() {
  const { session, data } = await loadAdminPageData();
  async function updateUserAssignment(formData: FormData) {
    "use server";
    await updateUserAssignmentAction(formData);
  }
  async function createManagedUser(formData: FormData) {
    "use server";
    await createManagedUserAction(formData);
  }

  return (
    <AdminShell user={session.user} currentPath="/admin/users">
      <p className="eyebrow">Admin Console</p>
      <h1>用户管理</h1>
      <p className="intro">管理员可创建真实登录账号，并调整用户部门归属与角色分配。</p>
      <section className="list-panel" aria-labelledby="create-user-title">
        <h2 id="create-user-title">创建用户</h2>
        <form action={createManagedUser} className="inline-admin-form">
          <input name="name" placeholder="姓名" required />
          <input name="email" type="email" placeholder="邮箱" required />
          <input name="password" type="password" placeholder="初始密码" minLength={6} required />
          <select name="departmentId" aria-label="新用户部门">
            <option value="">未分配部门</option>
            {data.departments.map((department) => (
              <option key={department.id} value={department.id}>{department.name}</option>
            ))}
          </select>
          <select name="roleId" aria-label="新用户角色" required>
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
          {data.profiles.map((profile) => (
            <li key={profile.id}>
              <strong>{profile.name}</strong>
              <span>{profile.email}</span>
              <small>当前角色：{profile.roleKeys.join("、") || "未分配"}</small>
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
          ))}
        </ul>
      </section>
    </AdminShell>
  );
}
