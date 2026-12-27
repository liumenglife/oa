import { redirect } from "next/navigation";
import { AdminShell, loadAdminPageData } from "../_lib";
import { createRoleAction, updateRolePermissionsAction } from "@/lib/admin-actions";

const builtinRoleKeys = new Set(["employee", "department_manager", "admin"]);

type AdminRolesPageProps = {
  searchParams?: Promise<{ error?: string; saved?: string }>;
};

export default async function AdminRolesPage({ searchParams }: AdminRolesPageProps) {
  const [{ session, data }, params] = await Promise.all([loadAdminPageData("admin:manage_roles"), searchParams]);

  async function createRole(formData: FormData) {
    "use server";
    const result = await createRoleAction(formData);
    if (!result.ok) {
      redirect(`/admin/roles?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/roles?saved=created");
  }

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
      <p className="intro">
        维护系统基础角色与自定义业务角色线（如财务审核、法务审核、总经理），并配置各角色权限矩阵。
      </p>
      {params?.error ? (
        <p className="form-error" role="alert">
          操作失败：{params.error}
        </p>
      ) : null}
      {params?.saved === "created" ? (
        <p className="form-success" role="status">
          业务角色线已创建，可在下方为其分配权限，并在用户管理或流程模板中引用。
        </p>
      ) : null}
      {params?.saved === "1" ? (
        <p className="form-success" role="status">
          角色权限配置已保存。
        </p>
      ) : null}

      <section className="list-panel" aria-labelledby="create-role-title">
        <h2 id="create-role-title">新建业务角色线</h2>
        <form action={createRole} className="inline-admin-form">
          <input name="name" placeholder="角色名称，例如：财务审核" required />
          <input
            name="key"
            placeholder="角色标识，例如：finance"
            pattern="[a-z][a-z0-9_]{1,40}"
            title="以小写字母开头，仅含小写字母、数字和下划线（2-41位）"
            required
          />
          <input name="description" placeholder="角色职责说明（选填）" />
          <button type="submit">新建角色</button>
        </form>
      </section>

      <section className="list-panel" aria-labelledby="role-matrix-title">
        <h2 id="role-matrix-title">角色与权限矩阵</h2>
        <ul className="item-list">
          {data.roles.map((role) => (
            <li key={role.id}>
              <div className="item-meta-row">
                <strong>{role.name}</strong>
                <span className={builtinRoleKeys.has(role.key) ? "badge badge-neutral" : "badge badge-accent"}>
                  {builtinRoleKeys.has(role.key) ? "系统内置" : "业务角色线"}
                </span>
              </div>
              <span>{role.description || "未填写角色说明"}</span>
              <form action={updateRolePermissions} className="inline-admin-form">
                <input type="hidden" name="roleId" value={role.id} />
                <div className="permission-grid">
                  {data.permissions.map((permission) => (
                    <label key={permission.id}>
                      <input
                        type="checkbox"
                        name="permissionIds"
                        value={permission.id}
                        defaultChecked={role.permissionIds.includes(permission.id)}
                      />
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
