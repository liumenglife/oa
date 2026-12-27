"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import {
  bpmApprovalModeLabels,
  bpmAssigneeRuleLabels,
  bpmNodeRunStatusLabels,
  bpmNodeTypeLabels,
  type BpmApprovalMode,
  type BpmAssigneeRule,
  type BpmNodeType,
  type OrgDirectorySnapshot,
  type WorkflowNodeRunStatus,
} from "@/lib/bpm/types";

export type BpmCanvasNodeData = {
  nodeType: BpmNodeType;
  name: string;
  approvalMode?: BpmApprovalMode;
  assigneeRule?: BpmAssigneeRule;
  ruleSummary?: string;
  /** 只读详情页实时高亮状态 */
  runtimeStatus?: WorkflowNodeRunStatus | "unvisited";
  runtimeActors?: string[];
  runtimeNote?: string;
};

export type BpmCanvasFlowNode = Node<BpmCanvasNodeData, "bpmNode">;

export function summarizeAssigneeRule(
  rule: BpmAssigneeRule | undefined,
  directory?: OrgDirectorySnapshot,
): string {
  if (!rule) {
    return "未配置处理人";
  }

  switch (rule.type) {
    case "direct_manager":
      return "发起人直属领导";
    case "current_department_leader":
      return "发起人本部门负责人";
    case "department_leader_by_depth":
      return `组织树第 ${rule.targetDepth || 1} 级部门负责人`;
    case "reporting_chain":
      return `逐级汇报至第 ${rule.stopAtDepth ?? 1} 级部门`;
    case "position": {
      const pos = directory?.positions.find((p) => p.id === rule.positionId);
      return pos ? `岗位：${pos.name}` : "指定岗位";
    }
    case "role_line": {
      const role = directory?.roles.find((r) => r.key === rule.roleKey);
      const label = role?.name || rule.roleKey || "未选角色";
      return `角色线：${label}`;
    }
    case "specific_users": {
      const ids = rule.profileIds ?? [];
      if (ids.length === 0) {
        return "指定人员（未选）";
      }
      if (directory) {
        const names = ids
          .map((id) => directory.profiles.find((p) => p.id === id)?.name)
          .filter(Boolean) as string[];
        if (names.length > 0) {
          return names.length <= 2 ? `指定：${names.join("、")}` : `指定：${names.slice(0, 2).join("、")} 等 ${names.length} 人`;
        }
      }
      return `指定人员（${ids.length} 人）`;
    }
    default:
      return bpmAssigneeRuleLabels[(rule as BpmAssigneeRule).type] ?? "处理人规则";
  }
}

const runtimeLabelMap: Record<WorkflowNodeRunStatus | "unvisited", string> = {
  ...bpmNodeRunStatusLabels,
  unvisited: "未流转",
};

export function BpmCustomNode({ data, selected }: NodeProps<BpmCanvasFlowNode>) {
  const showTarget = data.nodeType !== "start";
  const showSource = data.nodeType !== "end";
  const statusClass = data.runtimeStatus ? ` is-runtime-${data.runtimeStatus}` : "";
  const selectedClass = selected ? " is-selected" : "";

  return (
    <div className={`bpm-node-card type-${data.nodeType}${statusClass}${selectedClass}`}>
      {showTarget ? (
        <Handle
          type="target"
          position={Position.Left}
          className="bpm-node-handle"
          aria-label="流入连接点"
        />
      ) : null}

      <div className="bpm-node-card-header">
        <span className="bpm-node-type-tag">{bpmNodeTypeLabels[data.nodeType]}</span>
        {data.nodeType === "approval" && data.approvalMode ? (
          <span className="bpm-node-mode-tag">{bpmApprovalModeLabels[data.approvalMode]}</span>
        ) : null}
        {data.runtimeStatus ? (
          <span className={`bpm-node-runtime-tag status-${data.runtimeStatus}`}>
            {runtimeLabelMap[data.runtimeStatus]}
          </span>
        ) : null}
      </div>

      <div className="bpm-node-card-title">{data.name}</div>

      {data.ruleSummary ? (
        <div className="bpm-node-card-sub">{data.ruleSummary}</div>
      ) : null}

      {data.runtimeActors && data.runtimeActors.length > 0 ? (
        <div className="bpm-node-card-actors">
          处理人：{data.runtimeActors.join("、")}
        </div>
      ) : null}

      {data.runtimeNote ? (
        <div className="bpm-node-card-note">{data.runtimeNote}</div>
      ) : null}

      {showSource ? (
        <Handle
          type="source"
          position={Position.Right}
          className="bpm-node-handle"
          aria-label="流出连接点"
        />
      ) : null}
    </div>
  );
}

export const bpmNodeTypes = {
  bpmNode: BpmCustomNode,
};
