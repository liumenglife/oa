import { redirect } from "next/navigation";
import { AdminOrgTree } from "@/components/admin-org-tree";
import { AdminShell, loadAdminPageData } from "../_lib";
import {
  createDepartmentAction,
  createPositionAction,
  deleteDepartmentAction,
  deletePositionAction,
  updateDepartmentAction,
} from "@/lib/admin-actions";

type AdminOrganizationPageProps = {
  searchParams?: Promise<{ error?: string; saved?: string; selected?: string }>;
};

const savedMessages: Record<string, string> = {
  created: "组织节点已新增。",
  updated: "组织节点配置已保存。",
  deleted: "组织节点已删除。",
  position_created: "岗位已新增。",
  position_deleted: "岗位已删除。",
};

export default async function AdminOrganizationPage({ searchParams }: AdminOrganizationPageProps) {
  const [{ session, data }, params] = await Promise.all([loadAdminPageData("admin:manage_org"), searchParams]);

  async function createDepartment(formData: FormData) {
    "use server";
    const result = await createDepartmentAction(formData);
    if (!result.ok) {
      redirect(`/admin/organization?error=${encodeURIComponent(result.error)}`);
    }
    const selectedQuery = result.departmentId ? `&selected=${encodeURIComponent(result.departmentId)}` : "";
    redirect(`/admin/organization?saved=created${selectedQuery}`);
  }

  async function updateDepartment(formData: FormData) {
    "use server";
    const result = await updateDepartmentAction(formData);
    const deptId = formData.get("departmentId");
    const selectedQuery = typeof deptId === "string" && deptId ? `&selected=${encodeURIComponent(deptId)}` : "";
    if (!result.ok) {
      redirect(`/admin/organization?error=${encodeURIComponent(result.error)}${selectedQuery}`);
    }
    redirect(`/admin/organization?saved=updated${selectedQuery}`);
  }

  async function deleteDepartment(formData: FormData) {
    "use server";
    const result = await deleteDepartmentAction(formData);
    if (!result.ok) {
      const deptId = formData.get("departmentId");
      const selectedQuery = typeof deptId === "string" && deptId ? `&selected=${encodeURIComponent(deptId)}` : "";
      redirect(`/admin/organization?error=${encodeURIComponent(result.error)}${selectedQuery}`);
    }
    redirect("/admin/organization?saved=deleted");
  }

  async function createPosition(formData: FormData) {
    "use server";
    const result = await createPositionAction(formData);
    const deptId = formData.get("departmentId");
    const selectedQuery = typeof deptId === "string" && deptId ? `&selected=${encodeURIComponent(deptId)}` : "";
    if (!result.ok) {
      redirect(`/admin/organization?error=${encodeURIComponent(result.error)}${selectedQuery}`);
    }
    redirect(`/admin/organization?saved=position_created${selectedQuery}`);
  }

  async function deletePosition(formData: FormData) {
    "use server";
    const result = await deletePositionAction(formData);
    const deptId = formData.get("departmentId");
    const selectedQuery = typeof deptId === "string" && deptId ? `&selected=${encodeURIComponent(deptId)}` : "";
    if (!result.ok) {
      redirect(`/admin/organization?error=${encodeURIComponent(result.error)}${selectedQuery}`);
    }
    redirect(`/admin/organization?saved=position_deleted${selectedQuery}`);
  }

  const savedNotice = params?.saved ? savedMessages[params.saved] : null;

  return (
    <AdminShell user={session.user} currentPath="/admin/organization">
      <h1>组织架构</h1>
      <p className="intro">
        支持无限层级配置机构/公司与部门树、维护组织负责人与挂接岗位，为 BPM 流程动态寻人提供组织底座。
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
      <AdminOrgTree
        departments={data.departments}
        positions={data.positions}
        profiles={data.profiles}
        roles={data.roles}
        selectedId={params?.selected}
        actions={{
          createDepartment,
          updateDepartment,
          deleteDepartment,
          createPosition,
          deletePosition,
        }}
      />
    </AdminShell>
  );
}
