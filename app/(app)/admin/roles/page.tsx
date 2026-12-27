import { AdminShell, loadAdminPageData } from "../_lib";
import { updateRolePermissionsAction } from "@/lib/admin-actions";

export default async function AdminRolesPage() {
  const { session, data } = await loadAdminPageData();
  async function updateRolePermissions(formData: FormData) {
    "use server";
    await updateRolePermissionsAction(formData);
  }

  return (
    <AdminShell user={session.user} currentPath="/admin/roles">
      <p className="eyebrow">Admin Console</p>
      <h1>角色权限</h1>
      <p className="intro">管理员可查看角色与权限矩阵，并提交角色权限分配。</p>
      <section className="list-panel" aria-labelledby="role-matrix-title">
        <h2 id="role-matrix-title">角色与权限矩阵</h2>
        <ul className="item-list">
          {data.roles.map((role) => (
            <li key={role.id}>
              <strong>{role.name}</strong>
              <span>{role.description ?? role.key}</span>
              <form action={updateRolePermissions} className="inline-admin-form">
                <input type="hidden" name="roleId" value={role.id} />
                <div className="permission-grid">
                  {data.permissions.map((permission) => (
                    <label key={permission.id}>
                      <input type="checkbox" name="permissionIds" value={permission.id} defaultChecked={role.permissionIds.includes(permission.id)} />
                      {permission.name}
                    </label>
                  ))}
                </div>
                <button type="submit">保存权限</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </AdminShell>
  );
}
