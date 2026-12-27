"use client";

import { useMemo } from "react";
import {
  publishCategoryLabels,
  publishScopeLabels,
  type FreeFlowApprovalStep,
  type FreeFlowPlanConfig,
  type PublishCategory,
  type PublishScopeType,
} from "@/lib/bpm/free-flow";
import {
  bpmApprovalModeLabels,
  type BpmApprovalMode,
  type OrgDirectorySnapshot,
} from "@/lib/bpm/types";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";

type FreeFlowBuilderProps = {
  value: FreeFlowPlanConfig;
  onChange: (next: FreeFlowPlanConfig) => void;
  directory: OrgDirectorySnapshot;
  creatorId: string;
};

const approvalModes: BpmApprovalMode[] = ["serial", "parallel", "countersign"];
const publishCategories: PublishCategory[] = ["red_header", "notice", "news", "policy"];

export function FreeFlowBuilder({
  value,
  onChange,
  directory,
  creatorId,
}: FreeFlowBuilderProps) {
  const flatOrgNodes = useMemo(
    () => flattenOrgTree(buildOrgTree(directory.departments)),
    [directory.departments],
  );
  const profileNameMap = useMemo(
    () => new Map(directory.profiles.map((p) => [p.id, p.name])),
    [directory.profiles],
  );
  const approvableProfiles = useMemo(
    () => directory.profiles.filter((p) => p.id !== creatorId),
    [creatorId, directory.profiles],
  );
  const unassignedApprovable = useMemo(
    () =>
      approvableProfiles.filter(
        (p) => !p.departmentId || !flatOrgNodes.some((o) => o.id === p.departmentId),
      ),
    [approvableProfiles, flatOrgNodes],
  );
  const unassignedAll = useMemo(
    () =>
      directory.profiles.filter(
        (p) => !p.departmentId || !flatOrgNodes.some((o) => o.id === p.departmentId),
      ),
    [directory.profiles, flatOrgNodes],
  );

  const addStep = () => {
    const idx = value.steps.length + 1;
    const nextStep: FreeFlowApprovalStep = {
      id: `step_${Date.now().toString(36)}_${idx}`,
      name: idx === 1 ? "部门审核" : `审批节点 ${idx}`,
      approvalMode: "serial",
      assigneeIds: [],
    };
    onChange({
      ...value,
      steps: [...value.steps, nextStep],
    });
  };

  const updateStep = (index: number, patch: Partial<FreeFlowApprovalStep>) => {
    onChange({
      ...value,
      steps: value.steps.map((step, i) => (i === index ? { ...step, ...patch } : step)),
    });
  };

  const removeStep = (index: number) => {
    onChange({
      ...value,
      steps: value.steps.filter((_, i) => i !== index),
    });
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= value.steps.length) return;
    const next = [...value.steps];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange({ ...value, steps: next });
  };

  const toggleStepAssignee = (stepIndex: number, profileId: string) => {
    const step = value.steps[stepIndex];
    if (!step) return;
    const exists = step.assigneeIds.includes(profileId);
    const nextIds = exists
      ? step.assigneeIds.filter((id) => id !== profileId)
      : [...step.assigneeIds, profileId];
    updateStep(stepIndex, { assigneeIds: nextIds });
  };

  const toggleCcRecipient = (profileId: string) => {
    const exists = value.ccRecipientIds.includes(profileId);
    const nextIds = exists
      ? value.ccRecipientIds.filter((id) => id !== profileId)
      : [...value.ccRecipientIds, profileId];
    onChange({ ...value, ccRecipientIds: nextIds });
  };

  const toggleScopeDepartment = (deptId: string) => {
    const current = value.publishConfig.scopeDepartmentIds;
    const exists = current.includes(deptId);
    const nextIds = exists ? current.filter((id) => id !== deptId) : [...current, deptId];
    onChange({
      ...value,
      publishConfig: {
        ...value.publishConfig,
        scopeDepartmentIds: nextIds,
      },
    });
  };

  return (
    <div className="free-flow-panel" aria-label="通用公文自由流程编排">
      <div className="free-flow-head">
        <div>
          <h3>审批流程自由编排</h3>
          <p className="free-flow-hint">
            自由配置本公文需经过的审批节点、审批人及串行 / 并行 / 会签规则；底层自动通过 BPM 引擎流转。
          </p>
        </div>
        <button type="button" className="secondary-btn" onClick={addStep}>
          + 添加审批节点
        </button>
      </div>

      {value.steps.length === 0 ? (
        <p className="empty-state">
          尚未添加审批节点。请点击右上角「+ 添加审批节点」，或直接勾选下方「需要发布到门户首页」提交至 OA 管理员确认发布。
        </p>
      ) : (
        <div className="free-flow-step-list">
          {value.steps.map((step, index) => (
            <div key={step.id} className="free-flow-step-card">
              <div className="free-flow-step-top">
                <span className="trajectory-step-index">{index + 1}</span>
                <input
                  value={step.name}
                  onChange={(e) => updateStep(index, { name: e.target.value })}
                  placeholder="节点名称（如：部门审核、法务会签）"
                  aria-label={`第 ${index + 1} 步节点名称`}
                />
                <select
                  value={step.approvalMode}
                  onChange={(e) =>
                    updateStep(index, { approvalMode: e.target.value as BpmApprovalMode })
                  }
                  aria-label={`第 ${index + 1} 步审批模式`}
                >
                  {approvalModes.map((mode) => (
                    <option key={mode} value={mode}>
                      {bpmApprovalModeLabels[mode]}
                      {mode === "serial"
                        ? "（依次审批）"
                        : mode === "parallel"
                          ? "（任一通过）"
                          : "（全部通过）"}
                    </option>
                  ))}
                </select>
                <div className="free-flow-step-controls">
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={index === 0}
                    onClick={() => moveStep(index, -1)}
                  >
                    上移
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={index === value.steps.length - 1}
                    onClick={() => moveStep(index, 1)}
                  >
                    下移
                  </button>
                  <button
                    type="button"
                    className="attachment-delete-btn"
                    onClick={() => removeStep(index)}
                  >
                    删除
                  </button>
                </div>
              </div>

              <div className="free-flow-selected-summary">
                <span>
                  已选审批人（{step.assigneeIds.length} 人）：
                  {step.assigneeIds.length > 0
                    ? step.assigneeIds.map((id) => profileNameMap.get(id) ?? "未知").join("、")
                    : "尚未选择"}
                </span>
              </div>

              <details className="free-flow-picker" open={step.assigneeIds.length === 0}>
                <summary>按组织树选择该节点审批人</summary>
                <div className="cc-org-groups">
                  {flatOrgNodes.map((org) => {
                    const members = approvableProfiles.filter((p) => p.departmentId === org.id);
                    if (members.length === 0) return null;
                    return (
                      <div key={org.id} className="cc-org-group">
                        <span className="cc-org-group-label">{org.pathLabel}</span>
                        <div className="checkbox-group">
                          {members.map((member) => (
                            <label key={member.id}>
                              <input
                                type="checkbox"
                                checked={step.assigneeIds.includes(member.id)}
                                onChange={() => toggleStepAssignee(index, member.id)}
                              />
                              <span>{member.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {unassignedApprovable.length > 0 ? (
                    <div className="cc-org-group">
                      <span className="cc-org-group-label">未分配部门</span>
                      <div className="checkbox-group">
                        {unassignedApprovable.map((member) => (
                          <label key={member.id}>
                            <input
                              type="checkbox"
                              checked={step.assigneeIds.includes(member.id)}
                              onChange={() => toggleStepAssignee(index, member.id)}
                            />
                            <span>{member.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </details>
            </div>
          ))}
        </div>
      )}

      {/* 按需末尾抄送节点 */}
      <div className="free-flow-section-box">
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={value.enableCc}
            onChange={(e) => onChange({ ...value, enableCc: e.target.checked })}
          />
          <span>
            <strong>审批完成后自动抄送指定人员</strong>（不勾选则审批完成后仅发起人与参与人可查阅）
          </span>
        </label>

        {value.enableCc ? (
          <div className="free-flow-sub-body">
            <div className="free-flow-selected-summary">
              <span>
                已选抄送人（{value.ccRecipientIds.length} 人）：
                {value.ccRecipientIds.length > 0
                  ? value.ccRecipientIds.map((id) => profileNameMap.get(id) ?? "未知").join("、")
                  : "请勾选抄送人"}
              </span>
            </div>
            <div className="cc-org-groups">
              {flatOrgNodes.map((org) => {
                const members = directory.profiles.filter((p) => p.departmentId === org.id);
                if (members.length === 0) return null;
                return (
                  <div key={org.id} className="cc-org-group">
                    <span className="cc-org-group-label">{org.pathLabel}</span>
                    <div className="checkbox-group">
                      {members.map((member) => (
                        <label key={member.id}>
                          <input
                            type="checkbox"
                            checked={value.ccRecipientIds.includes(member.id)}
                            onChange={() => toggleCcRecipient(member.id)}
                          />
                          <span>{member.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
              {unassignedAll.length > 0 ? (
                <div className="cc-org-group">
                  <span className="cc-org-group-label">未分配部门</span>
                  <div className="checkbox-group">
                    {unassignedAll.map((member) => (
                      <label key={member.id}>
                        <input
                          type="checkbox"
                          checked={value.ccRecipientIds.includes(member.id)}
                          onChange={() => toggleCcRecipient(member.id)}
                        />
                        <span>{member.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* 按需发布到门户首页（自动流转至 OA 管理员确认发布） */}
      <div className="free-flow-section-box">
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={value.publishConfig.shouldPublish}
            onChange={(e) =>
              onChange({
                ...value,
                publishConfig: {
                  ...value.publishConfig,
                  shouldPublish: e.target.checked,
                },
              })
            }
          />
          <span>
            <strong>审批通过后发布到门户首页</strong>（勾选后系统自动在末端追加「OA 管理员确认发布」把关节点）
          </span>
        </label>

        {value.publishConfig.shouldPublish ? (
          <div className="free-flow-sub-body">
            <div className="composer-field-grid">
              <label>
                <span>预选发布栏目</span>
                <select
                  value={value.publishConfig.category}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      publishConfig: {
                        ...value.publishConfig,
                        category: e.target.value as PublishCategory,
                      },
                    })
                  }
                >
                  {publishCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {publishCategoryLabels[cat]}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>预选可见范围</span>
                <select
                  value={value.publishConfig.scopeType}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      publishConfig: {
                        ...value.publishConfig,
                        scopeType: e.target.value as PublishScopeType,
                      },
                    })
                  }
                >
                  {(Object.keys(publishScopeLabels) as PublishScopeType[]).map((scope) => (
                    <option key={scope} value={scope}>
                      {publishScopeLabels[scope]}
                    </option>
                  ))}
                </select>
              </label>

              {value.publishConfig.category === "red_header" ? (
                <label className="composer-field-full">
                  <span>主送机关（红头文件选填）</span>
                  <input
                    value={value.publishConfig.recipientOrg ?? ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        publishConfig: {
                          ...value.publishConfig,
                          recipientOrg: e.target.value,
                        },
                      })
                    }
                    placeholder="例如：各事业部、各部门（管理员在核定发布时可继续修改）"
                  />
                </label>
              ) : null}
            </div>

            {value.publishConfig.scopeType === "departments" ? (
              <div className="cc-org-groups">
                <span className="cc-org-group-label">
                  勾选可见机构 / 部门（选中上级机构后，其所有下属部门成员均自动可见）
                </span>
                <div className="checkbox-group">
                  {flatOrgNodes.map((org) => (
                    <label key={org.id}>
                      <input
                        type="checkbox"
                        checked={value.publishConfig.scopeDepartmentIds.includes(org.id)}
                        onChange={() => toggleScopeDepartment(org.id)}
                      />
                      <span>{org.pathLabel}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            <p className="free-flow-hint">
              注：OA 管理员在最终「确认发布」节点可核定正式文号、微调栏目与范围并确认发布；发布后普通读者仅看正式发文内容，隐藏内部审批意见。
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
