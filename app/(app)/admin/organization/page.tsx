import { redirect } from "next/navigation";
import { AdminShell, loadAdminPageData } from "../_lib";
import { createDepartmentAction, updateDepartmentManagerAction } from "@/lib/admin-actions";

type AdminOrganizationPageProps = {
  searchParams?: Promise<{ error?: string; saved?: string }>;
};

export default async function AdminOrganizationPage({ searchParams }: AdminOrganizationPageProps) {
  const [{ session, data }, params] = await Promise.all([loadAdminPageData(), searchParams]);

  async function createDepartment(formData: FormData) {
    "use server";
    const result = await createDepartmentAction(formData);
    if (!result.ok) {
      redirect(`/admin/organization?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/organization?saved=created");
  }

  async function updateDepartmentManager(formData: FormData) {
    "use server";
    const result = await updateDepartmentManagerAction(formData);
    if (!result.ok) {
      redirect(`/admin/organization?error=${encodeURIComponent(result.error)}`);
    }
    redirect("/admin/organization?saved=manager");
  }

  return (
    <AdminShell user={session.user} currentPath="/admin/organization">
      <h1>组织架构</h1>
      <p className="intro">管理员可查看部门树/部门列表，并新增基础部门或配置部门主管用于流程审批人分配。</p>
      {params?.error ? (
        <p className="form-error" role="alert">
          操作失败：{params.error}
        </p>
      ) : null}
      {params?.saved === "created" ? (
        <p className="form-success" role="status">
          部门已新增。
        </p>
      ) : null}
      {params?.saved === "manager" ? (
        <p className="form-success" role="status">
          部门主管配置已保存。
        </p>
      ) : null}
      <form action={createDepartment} className="login-form">
        <label>
          部门名称
          <input name="name" placeholder="例如：财务部" required />
        </label>
        <label>
          上级部门
          <select name="parentId" defaultValue="">
            <option value="">无上级部门</option>
            {data.departments.map((department) => (
              <option key={department.id} value={department.id}>{department.name}</option>
            ))}
          </select>
        </label>
        <label>
          部门主管
          <select name="managerId" defaultValue="">
            <option value="">暂不指定</option>
            {data.profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>{profile.name}（{profile.email}）</option>
            ))}
          </select>
        </label>
        <button type="submit">新增部门</button>
      </form>
      <section className="list-panel" aria-labelledby="department-list-title">
        <h2 id="department-list-title">部门列表</h2>
        {data.departments.length === 0 ? <p className="empty-state">暂无部门。</p> : null}
        <ul className="item-list">
          {data.departments.map((department) => {
            const parent = data.departments.find((item) => item.id === department.parentId);
            const manager = data.profiles.find((profile) => profile.id === department.managerId);
            return (
              <li key={department.id}>
                <strong>{department.name}</strong>
                <span>上级部门：{parent?.name ?? "无"}</span>
                <small>部门主管：{manager?.name ?? "未配置"}</small>
                <form action={updateDepartmentManager} className="inline-admin-form">
                  <input type="hidden" name="departmentId" value={department.id} />
                  <select name="managerId" defaultValue={department.managerId ?? ""} aria-label={`${department.name} 部门主管`}>
                    <option value="">未配置部门主管</option>
                    {data.profiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>{profile.name}（{profile.email}）</option>
                    ))}
                  </select>
                  <button type="submit">保存主管</button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>
    </AdminShell>
  );
}
