"use client";

import { useMemo, useState } from "react";
import { PasswordInput } from "@/components/password-input";
import type { AdminDepartment, AdminPosition, AdminProfile, AdminRole } from "@/lib/admin";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";

const fallbackRoleNames: Record<string, string> = {
  employee: "普通员工",
  department_manager: "部门主管",
  manager: "部门主管",
  admin: "系统管理员",
};

type AdminUsersActions = {
  createUser: (formData: FormData) => Promise<void>;
  updateUserProfile: (formData: FormData) => Promise<void>;
  resetUserPassword: (formData: FormData) => Promise<void>;
};

type AdminUsersManagerProps = {
  currentProfileId: string;
  departments: AdminDepartment[];
  positions: AdminPosition[];
  profiles: AdminProfile[];
  roles: AdminRole[];
  actions: AdminUsersActions;
};

export function AdminUsersManager({
  currentProfileId,
  departments,
  positions,
  profiles,
  roles,
  actions,
}: AdminUsersManagerProps) {
  const flatDepts = useMemo(() => flattenOrgTree(buildOrgTree(departments)), [departments]);
  const deptById = useMemo(() => new Map(flatDepts.map((d) => [d.id, d])), [flatDepts]);
  const roleNameByKey = useMemo(() => new Map(roles.map((r) => [r.key, r.name])), [roles]);
  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const positionById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);

  const [keyword, setKeyword] = useState("");
  const [filterDept, setFilterDept] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "disabled">("all");
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return profiles.filter((profile) => {
      if (q && !profile.name.toLowerCase().includes(q) && !profile.email.toLowerCase().includes(q)) {
        return false;
      }
      if (filterDept && profile.departmentId !== filterDept) {
        return false;
      }
      if (filterRole && !profile.roleKeys.includes(filterRole)) {
        return false;
      }
      if (filterStatus !== "all" && profile.status !== filterStatus) {
        return false;
      }
      return true;
    });
  }, [profiles, keyword, filterDept, filterRole, filterStatus]);

  return (
    <>
      <section className="list-panel" aria-labelledby="create-user-title">
        <h2 id="create-user-title">创建用户</h2>
        <form action={actions.createUser} className="org-edit-grid">
          <label>
            姓名
            <input name="name" placeholder="例如：张三" required />
          </label>
          <label>
            登录邮箱
            <input
              name="email"
              type="email"
              placeholder="例如：zhangsan@example.com"
              autoComplete="off"
              required
            />
          </label>
          <label>
            初始密码
            <PasswordInput
              name="password"
              placeholder="至少 6 位"
              minLength={6}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            所属组织
            <select name="departmentId" defaultValue="" aria-label="新用户组织">
              <option value="">未分配组织</option>
              {flatDepts.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {"　".repeat(dept.depth)}{dept.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            直属领导（汇报线）
            <select name="directManagerId" defaultValue="" aria-label="新用户直属领导">
              <option value="">暂不指定</option>
              {profiles.filter((p) => p.status === "active").map((manager) => (
                <option key={manager.id} value={manager.id}>
                  {manager.name}（{manager.email}）
                </option>
              ))}
            </select>
          </label>
          <label>
            业务角色
            <select name="roleId" defaultValue="" aria-label="新用户角色" required>
              <option value="" disabled>请选择角色</option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>{role.name}</option>
              ))}
            </select>
          </label>
          {positions.length > 0 ? (
            <fieldset className="org-fieldset-full">
              <legend>分配岗位（可多选）</legend>
              <div className="checkbox-group">
                {positions.map((pos) => (
                  <label key={pos.id}>
                    <input type="checkbox" name="positionIds" value={pos.id} />
                    {deptById.get(pos.departmentId)?.name ? `${deptById.get(pos.departmentId)?.name} · ` : ""}{pos.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="org-edit-actions">
            <button type="submit" className="inline-action-btn">创建用户账号</button>
          </div>
        </form>
      </section>

      <section className="list-panel" aria-labelledby="user-list-title">
        <div className="org-section-header">
          <div>
            <h2 id="user-list-title">用户列表</h2>
            <p className="intro">支持维护成员组织归属、岗位、直属领导、业务角色、账号启停与密码重置。</p>
          </div>
          <span className="badge badge-neutral tabular-nums">
            共 {filteredProfiles.length} / {profiles.length} 人
          </span>
        </div>

        <div className="filter-bar" role="search" aria-label="筛选用户">
          <input
            type="search"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索姓名或邮箱"
            aria-label="搜索姓名或邮箱"
          />
          <select value={filterDept} onChange={(event) => setFilterDept(event.target.value)} aria-label="按组织筛选">
            <option value="">全部组织</option>
            {flatDepts.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {"　".repeat(dept.depth)}{dept.name}
              </option>
            ))}
          </select>
          <select value={filterRole} onChange={(event) => setFilterRole(event.target.value)} aria-label="按角色筛选">
            <option value="">全部角色</option>
            {roles.map((role) => (
              <option key={role.id} value={role.key}>{role.name}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value as "all" | "active" | "disabled")}
            aria-label="按状态筛选"
          >
            <option value="all">全部状态</option>
            <option value="active">仅看启用</option>
            <option value="disabled">仅看已停用</option>
          </select>
        </div>

        {filteredProfiles.length === 0 ? (
          <p className="empty-state">没有符合筛选条件的用户。</p>
        ) : (
          <ul className="item-list">
            {filteredProfiles.map((profile) => {
              const roleNames = profile.roleKeys.map((key) => roleNameByKey.get(key) ?? fallbackRoleNames[key] ?? key);
              const deptNode = profile.departmentId ? deptById.get(profile.departmentId) : null;
              const directManager = profile.directManagerId ? profileById.get(profile.directManagerId) : null;
              const posNames = profile.positionIds
                .map((pid) => positionById.get(pid)?.name)
                .filter(Boolean);
              const isSelf = profile.id === currentProfileId;
              const isExpanded = expandedUserId === profile.id;
              const isResetting = resettingUserId === profile.id;
              const currentRoleId = roles.find((role) => profile.roleKeys.includes(role.key))?.id ?? "";

              return (
                <li key={profile.id}>
                  <div className="org-detail-header">
                    <div>
                      <div className="item-meta-row">
                        <strong>{profile.name}</strong>
                        <span className={profile.status === "active" ? "badge badge-success" : "badge badge-danger"}>
                          {profile.status === "active" ? "启用" : "已停用"}
                        </span>
                        {isSelf ? <span className="badge badge-accent">当前登录</span> : null}
                      </div>
                      <span>{profile.email}</span>
                      <small>
                        当前角色：{roleNames.join("、") || "未分配"}
                        {" · "}所属组织：{deptNode?.pathLabel ?? "未分配"}
                        {" · "}直属领导：{directManager?.name ?? "未配置"}
                        {" · "}岗位：{posNames.join("、") || "未分配"}
                      </small>
                    </div>
                    <div className="form-actions">
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => {
                          setExpandedUserId(isExpanded ? null : profile.id);
                          setResettingUserId(null);
                        }}
                      >
                        {isExpanded ? "收起编辑" : "编辑档案"}
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => {
                          setResettingUserId(isResetting ? null : profile.id);
                          setExpandedUserId(null);
                        }}
                      >
                        {isResetting ? "取消重置" : "重置密码"}
                      </button>
                    </div>
                  </div>

                  {isExpanded ? (
                    <form action={actions.updateUserProfile} className="org-edit-grid user-edit-drawer">
                      <input type="hidden" name="profileId" value={profile.id} />
                      <label>
                        姓名
                        <input name="name" defaultValue={profile.name} required />
                      </label>
                      <label>
                        所属组织
                        <select name="departmentId" defaultValue={profile.departmentId ?? ""} aria-label={`${profile.name} 组织`}>
                          <option value="">未分配组织</option>
                          {flatDepts.map((dept) => (
                            <option key={dept.id} value={dept.id}>
                              {"　".repeat(dept.depth)}{dept.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        直属领导
                        <select name="directManagerId" defaultValue={profile.directManagerId ?? ""} aria-label={`${profile.name} 直属领导`}>
                          <option value="">未配置直属领导</option>
                          {profiles
                            .filter((candidate) => candidate.id !== profile.id && candidate.status === "active")
                            .map((candidate) => (
                              <option key={candidate.id} value={candidate.id}>
                                {candidate.name}（{candidate.email}）
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        业务角色
                        <select name="roleId" defaultValue={currentRoleId} aria-label={`${profile.name} 角色`} required>
                          <option value="" disabled>选择角色</option>
                          {roles.map((role) => (
                            <option key={role.id} value={role.id}>{role.name}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        账号状态
                        <select name="status" defaultValue={profile.status} aria-label={`${profile.name} 状态`} disabled={isSelf}>
                          <option value="active">启用</option>
                          <option value="disabled">停用（禁止登录）</option>
                        </select>
                        {isSelf ? <input type="hidden" name="status" value="active" /> : null}
                      </label>
                      {positions.length > 0 ? (
                        <fieldset className="org-fieldset-full">
                          <legend>岗位配置（可多选）</legend>
                          <div className="checkbox-group">
                            {positions.map((pos) => (
                              <label key={pos.id}>
                                <input
                                  type="checkbox"
                                  name="positionIds"
                                  value={pos.id}
                                  defaultChecked={profile.positionIds.includes(pos.id)}
                                />
                                {deptById.get(pos.departmentId)?.name ? `${deptById.get(pos.departmentId)?.name} · ` : ""}{pos.name}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ) : null}
                      <div className="org-edit-actions">
                        <button type="submit" className="inline-action-btn">保存档案修改</button>
                      </div>
                    </form>
                  ) : null}

                  {isResetting ? (
                    <form action={actions.resetUserPassword} className="inline-admin-form user-edit-drawer">
                      <input type="hidden" name="profileId" value={profile.id} />
                      <PasswordInput
                        name="newPassword"
                        minLength={6}
                        placeholder="输入新密码（至少 6 位）"
                        autoComplete="new-password"
                        required
                      />
                      <button type="submit">确认重置密码</button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
