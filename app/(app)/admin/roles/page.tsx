import { redirect } from "next/navigation";
import { AdminShell, loadAdminPageData } from "../_lib";
import { updateRolePermissionsAction } from "@/lib/admin-actions";

type AdminRolesPageProps = {
  searchParams?: Promise<{ error?: string; saved?: string }>;
};

export default async function AdminRolesPage({ searchParams }: AdminRolesPageProps) {
  const [{ session, data }, params] = await Promise.all([loadAdminPageData(), searchParams]);

  async function updateRolePermissions(formData: FormData) {
    "use server";
    const result = await updateRolePermissionsAction(formData);
    if (!result.ok) {
      redirect(`/admin/roles?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/roles?saved=1");
  }

  return (
    <AdminShell user={session.user} currentPath="/admin/roles">
      <h1>角色权限</h1>
      <p className="intro">管理员可查看角色与权限矩阵，并提交角色权限分配。</p>
      {params?.error ? (
        <p className="form-error" role="alert">
          权限保存失败：{params.error}
        </p>
      ) : null}
      {params?.saved === "1" ? (
        <p className="form-success" role="status">
          角色权限配置已保存。
        </p>
      ) : null}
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
