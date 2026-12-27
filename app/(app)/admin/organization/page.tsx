import { AdminShell, loadAdminPageData } from "../_lib";
import { createDepartmentAction } from "@/lib/admin-actions";

export default async function AdminOrganizationPage() {
  const { session, data } = await loadAdminPageData();
  async function createDepartment(formData: FormData) {
    "use server";
    await createDepartmentAction(formData);
  }

  return (
    <AdminShell user={session.user} currentPath="/admin/organization">
      <p className="eyebrow">Admin Console</p>
      <h1>组织架构</h1>
      <p className="intro">管理员可查看部门树/部门列表，并新增基础部门用于后续流程审批人配置。</p>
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
              </li>
            );
          })}
        </ul>
      </section>
    </AdminShell>
  );
}
