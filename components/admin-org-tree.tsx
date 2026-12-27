"use client";

import { useMemo, useState } from "react";
import type { AdminDepartment, AdminPosition, AdminProfile, AdminRole } from "@/lib/admin";
import { buildOrgTree, collectDescendantIds, flattenOrgTree, orgNodeTypeLabels, type OrgTreeNode } from "@/lib/org-tree";

type OrgTreeActions = {
  createDepartment: (formData: FormData) => Promise<void>;
  updateDepartment: (formData: FormData) => Promise<void>;
  deleteDepartment: (formData: FormData) => Promise<void>;
  createPosition: (formData: FormData) => Promise<void>;
  deletePosition: (formData: FormData) => Promise<void>;
};

type AdminOrgTreeProps = {
  departments: AdminDepartment[];
  positions: AdminPosition[];
  profiles: AdminProfile[];
  roles: AdminRole[];
  selectedId?: string;
  actions: OrgTreeActions;
};

export function AdminOrgTree({ departments, positions, profiles, roles, selectedId, actions }: AdminOrgTreeProps) {
  const treeRoots = useMemo(() => buildOrgTree(departments), [departments]);
  const flatNodes = useMemo(() => flattenOrgTree(treeRoots), [treeRoots]);
  const [activeId, setActiveId] = useState<string>(() => {
    if (selectedId && departments.some((d) => d.id === selectedId)) {
      return selectedId;
    }
    return flatNodes[0]?.id ?? "";
  });
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [showCreateRoot, setShowCreateRoot] = useState(false);

  const effectiveActiveId = departments.some((d) => d.id === activeId) ? activeId : (flatNodes[0]?.id ?? "");
  const activeNode = flatNodes.find((node) => node.id === effectiveActiveId) ?? null;

  const memberCountByDept = useMemo(() => {
    const counts = new Map<string, number>();
    for (const profile of profiles) {
      if (profile.departmentId) {
        counts.set(profile.departmentId, (counts.get(profile.departmentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [profiles]);

  const positionCountByDept = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pos of positions) {
      counts.set(pos.departmentId, (counts.get(pos.departmentId) ?? 0) + 1);
    }
    return counts;
  }, [positions]);

  const roleNameByKey = useMemo(() => new Map(roles.map((r) => [r.key, r.name])), [roles]);
  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const positionById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);

  const blockedParentIds = useMemo(() => {
    if (!activeNode) {
      return new Set<string>();
    }
    const descendants = collectDescendantIds(departments, activeNode.id);
    descendants.add(activeNode.id);
    return descendants;
  }, [activeNode, departments]);

  const activePositions = useMemo(
    () => (activeNode ? positions.filter((p) => p.departmentId === activeNode.id) : []),
    [activeNode, positions],
  );

  const activeMembers = useMemo(
    () => (activeNode ? profiles.filter((p) => p.departmentId === activeNode.id) : []),
    [activeNode, profiles],
  );

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const renderTreeNodes = (nodes: OrgTreeNode<AdminDepartment>[]) => (
    <ul className="org-tree-list">
      {nodes.map((node) => {
        const hasChildren = node.children.length > 0;
        const isCollapsed = collapsedIds.has(node.id);
        const isSelected = node.id === effectiveActiveId;
        const memberCount = memberCountByDept.get(node.id) ?? 0;
        const posCount = positionCountByDept.get(node.id) ?? 0;

        return (
          <li key={node.id} className="org-tree-item">
            <div className={isSelected ? "org-tree-row is-selected" : "org-tree-row"}>
              {hasChildren ? (
                <button
                  type="button"
                  className="org-tree-toggle"
                  onClick={() => toggleCollapse(node.id)}
                  aria-label={isCollapsed ? `展开 ${node.name}` : `折叠 ${node.name}`}
                >
                  {isCollapsed ? "+" : "−"}
                </button>
              ) : (
                <span className="org-tree-spacer" aria-hidden="true" />
              )}
              <button
                type="button"
                className="org-tree-node-btn"
                onClick={() => {
                  setActiveId(node.id);
                  setShowCreateRoot(false);
                }}
              >
                <span className={node.orgType === "company" ? "badge badge-accent" : "badge badge-neutral"}>
                  {node.orgType === "company" ? "机构" : "部门"}
                </span>
                <span className="org-tree-node-name">{node.name}</span>
                <span className="org-tree-node-counts tabular-nums">
                  {memberCount}人 · {posCount}岗
                </span>
              </button>
            </div>
            {hasChildren && !isCollapsed ? renderTreeNodes(node.children) : null}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="org-workspace">
      <aside className="org-tree-panel" aria-label="组织架构树">
        <div className="org-tree-panel-header">
          <div>
            <h2>组织树</h2>
            <small className="tabular-nums">共 {departments.length} 个组织 · {positions.length} 个岗位</small>
          </div>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setShowCreateRoot((prev) => !prev)}
          >
            {showCreateRoot ? "关闭新增" : "+ 新增组织"}
          </button>
        </div>

        {showCreateRoot ? (
          <form action={actions.createDepartment} className="org-quick-form">
            <h3>新增组织节点</h3>
            <label>
              组织名称
              <input name="name" placeholder="例如：集团总部 / 研发中心 / 财务部" required />
            </label>
            <label>
              组织类型
              <select name="orgType" defaultValue="department">
                <option value="company">机构/公司</option>
                <option value="department">部门</option>
              </select>
            </label>
            <label>
              上级组织
              <select name="parentId" defaultValue={activeNode?.id ?? ""}>
                <option value="">作为顶级组织</option>
                {flatNodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {"　".repeat(node.depth)}{node.name}（{orgNodeTypeLabels[node.orgType]}）
                  </option>
                ))}
              </select>
            </label>
            <label>
              负责人
              <select name="managerId" defaultValue="">
                <option value="">暂不指定</option>
                {profiles.filter((p) => p.status === "active").map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}（{profile.email}）
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="inline-action-btn">创建组织节点</button>
          </form>
        ) : null}

        {treeRoots.length === 0 ? (
          <p className="empty-state">暂无组织节点，请点击右上角「+ 新增组织」创建。</p>
        ) : (
          renderTreeNodes(treeRoots)
        )}
      </aside>

      <div className="org-detail-column">
        {activeNode ? (
          <>
            <section className="list-panel" aria-labelledby="selected-org-title">
              <div className="org-detail-header">
                <div>
                  <div className="item-meta-row">
                    <h2 id="selected-org-title">{activeNode.name}</h2>
                    <span className={activeNode.orgType === "company" ? "badge badge-accent" : "badge badge-neutral"}>
                      {orgNodeTypeLabels[activeNode.orgType]}
                    </span>
                    <span className="badge badge-neutral tabular-nums">第 {activeNode.depth + 1} 级</span>
                  </div>
                  <p className="intro">完整路径：{activeNode.pathLabel}</p>
                </div>
                <div className="org-delete-guard">
                  {activeNode.children.length > 0 || activeMembers.length > 0 ? (
                    <small className="item-note">
                      当前含 {activeNode.children.length} 个下级组织、{activeMembers.length} 名在编成员，需清空后才可删除
                    </small>
                  ) : (
                    <form action={actions.deleteDepartment}>
                      <input type="hidden" name="departmentId" value={activeNode.id} />
                      <button type="submit" className="inline-action-btn danger-btn">
                        删除此组织
                      </button>
                    </form>
                  )}
                </div>
              </div>

              <form key={activeNode.id} action={actions.updateDepartment} className="org-edit-grid">
                <input type="hidden" name="departmentId" value={activeNode.id} />
                <label>
                  组织名称
                  <input name="name" defaultValue={activeNode.name} required />
                </label>
                <label>
                  组织类型
                  <select name="orgType" defaultValue={activeNode.orgType}>
                    <option value="company">机构/公司</option>
                    <option value="department">部门</option>
                  </select>
                </label>
                <label>
                  上级组织
                  <select name="parentId" defaultValue={activeNode.parentId ?? ""}>
                    <option value="">无（作为顶级组织）</option>
                    {flatNodes
                      .filter((node) => !blockedParentIds.has(node.id))
                      .map((node) => (
                        <option key={node.id} value={node.id}>
                          {"　".repeat(node.depth)}{node.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  组织负责人
                  <select name="managerId" defaultValue={activeNode.managerId ?? ""}>
                    <option value="">未配置负责人</option>
                    {profiles.filter((p) => p.status === "active").map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}（{profile.email}）
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  同级排序号
                  <input name="sortOrder" type="number" defaultValue={activeNode.sortOrder} />
                </label>
                <div className="org-edit-actions">
                  <button type="submit" className="inline-action-btn">保存组织设置</button>
                </div>
              </form>
            </section>

            <section className="list-panel" aria-labelledby="org-positions-title">
              <div className="org-section-header">
                <div>
                  <h2 id="org-positions-title">本组织岗位管理</h2>
                  <p className="intro">岗位挂载于当前组织节点下，可供人员兼任或 BPM 审批节点按岗位动态寻人。</p>
                </div>
                <span className="badge badge-neutral tabular-nums">{activePositions.length} 个岗位</span>
              </div>

              <form key={`pos-${activeNode.id}`} action={actions.createPosition} className="inline-admin-form">
                <input type="hidden" name="departmentId" value={activeNode.id} />
                <input name="name" placeholder="岗位名称，例如：研发总监 / 财务复核岗" required />
                <select name="parentPositionId" defaultValue="" aria-label="上级岗位">
                  <option value="">无上级岗位</option>
                  {positions.map((pos) => (
                    <option key={pos.id} value={pos.id}>
                      {pos.name}
                    </option>
                  ))}
                </select>
                <input name="description" placeholder="岗位职责说明（选填）" />
                <button type="submit">新增岗位</button>
              </form>

              {activePositions.length === 0 ? (
                <p className="empty-state">当前组织下尚未配置岗位。</p>
              ) : (
                <ul className="item-list">
                  {activePositions.map((position) => {
                    const holders = profiles.filter((p) => p.positionIds.includes(position.id));
                    const parentPos = position.parentPositionId ? positionById.get(position.parentPositionId) : null;
                    return (
                      <li key={position.id}>
                        <div className="item-meta-row">
                          <strong>{position.name}</strong>
                          {parentPos ? <span className="badge badge-neutral">上级岗位：{parentPos.name}</span> : null}
                          <span className="badge badge-neutral tabular-nums">{holders.length} 名在岗</span>
                        </div>
                        {position.description ? <span>{position.description}</span> : null}
                        <small>
                          在岗人员：{holders.length > 0 ? holders.map((h) => h.name).join("、") : "暂无成员"}
                        </small>
                        <div className="form-actions">
                          <form action={actions.deletePosition}>
                            <input type="hidden" name="positionId" value={position.id} />
                            <input type="hidden" name="departmentId" value={activeNode.id} />
                            <button type="submit" className="inline-action-btn danger-btn">删除岗位</button>
                          </form>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="list-panel" aria-labelledby="org-members-title">
              <div className="org-section-header">
                <div>
                  <h2 id="org-members-title">直属成员列表</h2>
                  <p className="intro">如需调整成员岗位、直属领导或账号状态，请前往「用户管理」。</p>
                </div>
                <span className="badge badge-neutral tabular-nums">{activeMembers.length} 名成员</span>
              </div>
              {activeMembers.length === 0 ? (
                <p className="empty-state">当前组织下暂无直属成员。</p>
              ) : (
                <ul className="item-list">
                  {activeMembers.map((member) => {
                    const directManager = member.directManagerId ? profileById.get(member.directManagerId) : null;
                    const memberPosNames = member.positionIds
                      .map((pid) => positionById.get(pid)?.name)
                      .filter(Boolean);
                    const memberRoleNames = member.roleKeys.map((key) => roleNameByKey.get(key) ?? key);

                    return (
                      <li key={member.id}>
                        <div className="item-meta-row">
                          <strong>{member.name}</strong>
                          <span className={member.status === "active" ? "badge badge-success" : "badge badge-danger"}>
                            {member.status === "active" ? "启用" : "已停用"}
                          </span>
                          {activeNode.managerId === member.id ? (
                            <span className="badge badge-accent">本组织负责人</span>
                          ) : null}
                        </div>
                        <span>{member.email}</span>
                        <small>
                          角色：{memberRoleNames.join("、") || "未分配"}
                          {" · "}直属领导：{directManager?.name ?? "未配置"}
                          {" · "}岗位：{memberPosNames.join("、") || "未分配"}
                        </small>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        ) : (
          <section className="list-panel">
            <p className="empty-state">请先在左侧选择或新增一个组织节点。</p>
          </section>
        )}
      </div>
    </div>
  );
}
