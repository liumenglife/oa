"use client";

import "@xyflow/react/dist/style.css";

import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  addEdge,
  type Connection,
  type Edge,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import {
  bpmNodeTypes,
  summarizeAssigneeRule,
  type BpmCanvasFlowNode,
} from "@/components/bpm-flow-nodes";
import {
  bpmApprovalModeLabels,
  bpmAssigneeRuleLabels,
  bpmNodeTypeLabels,
  type BpmApprovalMode,
  type BpmAssigneeRule,
  type BpmConditionClause,
  type BpmConditionOperator,
  type BpmEmptyAssigneeStrategy,
  type BpmGraphEdge,
  type BpmGraphNode,
  type BpmNodeType,
  type BpmWorkflowGraph,
  type OrgDirectorySnapshot,
} from "@/lib/bpm/types";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import { saveWorkflowTemplateAction } from "@/lib/workflow-template-actions";
import {
  autoLayoutWorkflowGraph,
  templateFieldTypeLabels,
  workflowFlowModeLabels,
  type TemplateFieldType,
  type WorkflowFlowMode,
  type WorkflowTemplateField,
} from "@/lib/workflow-templates";

type DesignerTab = "canvas" | "form" | "meta";

type BpmWorkflowDesignerProps = {
  mode: "create" | "edit";
  templateId?: string;
  initialKey: string;
  initialName: string;
  initialDescription: string;
  initialFlowMode?: WorkflowFlowMode;
  initialVersion?: number;
  initialIsActive: boolean;
  initialFields: WorkflowTemplateField[];
  initialGraph: BpmWorkflowGraph;
  directory: OrgDirectorySnapshot;
};

const PALETTE_ITEMS: Array<{ type: BpmNodeType; title: string; hint: string }> = [
  { type: "approval", title: "人工审批", hint: "支持串行 / 并行 / 会签" },
  { type: "condition", title: "条件分支", hint: "按表单或组织属性分流" },
  { type: "parallel_split", title: "并行分支", hint: "同时发起多条审批线" },
  { type: "parallel_join", title: "并行汇聚", hint: "等待全部并行分支汇合" },
  { type: "cc", title: "自动抄送", hint: "自动抄送并继续流转" },
  { type: "end", title: "结束节点", hint: "流程归档终结节点" },
];

const OPERATOR_LABELS: Record<BpmConditionOperator, string> = {
  eq: "等于",
  neq: "不等于",
  gt: "大于",
  gte: "大于等于",
  lt: "小于",
  lte: "小于等于",
  in: "属于集合（逗号分隔）",
  not_in: "不属于集合",
  contains: "包含",
  is_empty: "为空",
  not_empty: "不为空",
};

const EMPTY_STRATEGY_LABELS: Record<BpmEmptyAssigneeStrategy, string> = {
  error: "报错拦截提交",
  fallback_admin: "自动回退给系统管理员",
  auto_skip: "自动跳过该节点",
};

function toFlowNodes(
  graphNodes: BpmGraphNode[],
  directory: OrgDirectorySnapshot,
): BpmCanvasFlowNode[] {
  return graphNodes.map((node) => ({
    id: node.id,
    type: "bpmNode",
    position: node.position ?? { x: 100, y: 120 },
    data: {
      nodeType: node.type,
      name: node.name,
      approvalMode: node.approvalMode,
      assigneeRule: node.assigneeRule,
      ruleSummary:
        node.type === "approval" || node.type === "cc"
          ? summarizeAssigneeRule(node.assigneeRule, directory)
          : undefined,
    },
  }));
}

function toFlowEdges(graphEdges: BpmGraphEdge[]): Edge[] {
  return graphEdges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: edge.label || (edge.isDefault ? "默认分支" : undefined),
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
    style: { strokeWidth: 1.75, stroke: edge.isDefault ? "#71717a" : "#2563eb" },
    labelStyle: { fontSize: 12, fill: "#18181b", fontWeight: 500 },
    labelBgStyle: { fill: "#ffffff", fillOpacity: 0.94 },
    labelBgPadding: [6, 3] as [number, number],
  }));
}

export function BpmWorkflowDesigner({
  mode,
  templateId,
  initialKey,
  initialName,
  initialDescription,
  initialFlowMode = "fixed",
  initialVersion = 1,
  initialIsActive,
  initialFields,
  initialGraph,
  directory,
}: BpmWorkflowDesignerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<DesignerTab>("canvas");

  // 模板元数据
  const [templateKey, setTemplateKey] = useState(initialKey);
  const [templateName, setTemplateName] = useState(initialName);
  const [templateDescription, setTemplateDescription] = useState(initialDescription);
  const [flowMode, setFlowMode] = useState<WorkflowFlowMode>(initialFlowMode);
  const [isActive, setIsActive] = useState(initialIsActive);

  // 业务表单字段
  const [fields, setFields] = useState<WorkflowTemplateField[]>(initialFields);

  // 领域图定义与 ReactFlow 受控节点/连线
  const [domainNodes, setDomainNodes] = useState<BpmGraphNode[]>(initialGraph.nodes);
  const [domainEdges, setDomainEdges] = useState<BpmGraphEdge[]>(initialGraph.edges);
  const [flowNodes, setFlowNodes] = useState<BpmCanvasFlowNode[]>(() =>
    toFlowNodes(initialGraph.nodes, directory),
  );
  const [flowEdges, setFlowEdges] = useState<Edge[]>(() => toFlowEdges(initialGraph.edges));

  // 当前选中项
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    initialGraph.nodes.find((n) => n.type === "approval")?.id ?? null,
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const flatOrgNodes = useMemo(() => {
    const roots = buildOrgTree(directory.departments);
    return flattenOrgTree(roots);
  }, [directory.departments]);

  const selectedNode = useMemo(
    () => domainNodes.find((n) => n.id === selectedNodeId) ?? null,
    [domainNodes, selectedNodeId],
  );
  const selectedEdge = useMemo(
    () => domainEdges.find((e) => e.id === selectedEdgeId) ?? null,
    [domainEdges, selectedEdgeId],
  );
  const selectedEdgeSourceNode = useMemo(
    () => (selectedEdge ? domainNodes.find((n) => n.id === selectedEdge.source) ?? null : null),
    [domainNodes, selectedEdge],
  );

  const conditionFieldOptions = useMemo(() => {
    const customFields = fields.map((f) => ({
      value: `form.${f.key}`,
      label: `表单：${f.label} (${f.key})`,
    }));
    return [
      ...customFields,
      { value: "urgency", label: "内置：紧急程度 (normal / urgent / critical)" },
      { value: "creator.departmentName", label: "组织：发起人所属部门名称" },
      { value: "creator.roleKeys", label: "组织：发起人角色标识" },
      { value: "title", label: "内置：单据标题" },
    ];
  }, [fields]);

  const syncDomainNodes = useCallback(
    (updater: (prev: BpmGraphNode[]) => BpmGraphNode[]) => {
      setDomainNodes((prev) => {
        const next = updater(prev);
        setFlowNodes(toFlowNodes(next, directory));
        return next;
      });
    },
    [directory],
  );

  const syncDomainEdges = useCallback((updater: (prev: BpmGraphEdge[]) => BpmGraphEdge[]) => {
    setDomainEdges((prev) => {
      const next = updater(prev);
      setFlowEdges(toFlowEdges(next));
      return next;
    });
  }, []);

  const onNodesChange: OnNodesChange<BpmCanvasFlowNode> = useCallback((changes) => {
    setFlowNodes((prev) => {
      const next = changes.applyTo(prev);
      const posMap = new Map(next.map((n) => [n.id, n.position]));
      const nextIds = new Set(next.map((n) => n.id));
      setDomainNodes((prevDomain) =>
        prevDomain
          .filter((n) => nextIds.has(n.id) || n.type === "start")
          .map((n) => ({
            ...n,
            position: posMap.get(n.id) ?? n.position,
          })),
      );
      return next;
    });
  }, []);

  const onEdgesChange: OnEdgesChange<Edge> = useCallback((changes) => {
    setFlowEdges((prev) => {
      const next = changes.applyTo(prev);
      const nextIds = new Set(next.map((e) => e.id));
      setDomainEdges((prevDomain) => prevDomain.filter((e) => nextIds.has(e.id)));
      return next;
    });
  }, []);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) {
        return;
      }
      const edgeId = `e_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const newEdge: BpmGraphEdge = {
        id: edgeId,
        source: connection.source,
        target: connection.target,
      };
      setDomainEdges((prev) => {
        if (prev.some((e) => e.source === connection.source && e.target === connection.target)) {
          return prev;
        }
        const next = [...prev, newEdge];
        setFlowEdges((prevFlow) =>
          addEdge(
            {
              ...connection,
              id: edgeId,
              markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
              style: { strokeWidth: 1.75, stroke: "#2563eb" },
            },
            prevFlow,
          ),
        );
        return next;
      });
      setSelectedNodeId(null);
      setSelectedEdgeId(edgeId);
    },
    [],
  );

  const handleAddNode = (nodeType: BpmNodeType) => {
    const id = `${nodeType}_${Date.now().toString(36)}`;
    const maxX = domainNodes.reduce((acc, n) => Math.max(acc, n.position?.x ?? 0), 60);
    const newNode: BpmGraphNode = {
      id,
      type: nodeType,
      name:
        nodeType === "approval"
          ? "新审批节点"
          : nodeType === "cc"
            ? "自动抄送节点"
            : nodeType === "condition"
              ? "条件分支网关"
              : nodeType === "parallel_split"
                ? "并行分支"
                : nodeType === "parallel_join"
                  ? "并行汇聚"
                  : bpmNodeTypeLabels[nodeType],
      position: { x: Math.min(maxX + 240, 1280), y: 120 + (domainNodes.length % 3) * 110 },
      ...(nodeType === "approval"
        ? {
            approvalMode: "serial" as BpmApprovalMode,
            assigneeRule: { type: "current_department_leader" } as BpmAssigneeRule,
            emptyAssigneeStrategy: "fallback_admin" as BpmEmptyAssigneeStrategy,
            allowSelfApprove: false,
          }
        : {}),
      ...(nodeType === "cc"
        ? {
            assigneeRule: { type: "direct_manager", fallbackToCurrentDepartmentLeader: true } as BpmAssigneeRule,
          }
        : {}),
    };

    syncDomainNodes((prev) => [...prev, newNode]);
    setSelectedEdgeId(null);
    setSelectedNodeId(id);
    setFeedback(null);
  };

  const handleAutoLayout = () => {
    const laidOut = autoLayoutWorkflowGraph({
      version: initialGraph.version,
      nodes: domainNodes,
      edges: domainEdges,
    });
    syncDomainNodes(() => laidOut.nodes);
  };

  const updateSelectedNode = (patch: Partial<BpmGraphNode>) => {
    if (!selectedNodeId) return;
    syncDomainNodes((prev) =>
      prev.map((node) => (node.id === selectedNodeId ? { ...node, ...patch } : node)),
    );
  };

  const deleteSelectedNode = () => {
    if (!selectedNode || selectedNode.type === "start") {
      return;
    }
    const targetId = selectedNode.id;
    syncDomainNodes((prev) => prev.filter((n) => n.id !== targetId));
    syncDomainEdges((prev) => prev.filter((e) => e.source !== targetId && e.target !== targetId));
    setSelectedNodeId(null);
  };

  const updateSelectedEdge = (patch: Partial<BpmGraphEdge>) => {
    if (!selectedEdgeId) return;
    syncDomainEdges((prev) =>
      prev.map((edge) => (edge.id === selectedEdgeId ? { ...edge, ...patch } : edge)),
    );
  };

  const deleteSelectedEdge = () => {
    if (!selectedEdgeId) return;
    const targetId = selectedEdgeId;
    syncDomainEdges((prev) => prev.filter((e) => e.id !== targetId));
    setSelectedEdgeId(null);
  };

  const changeRuleType = (ruleType: BpmAssigneeRule["type"]) => {
    if (!selectedNode) return;
    let nextRule: BpmAssigneeRule;
    switch (ruleType) {
      case "direct_manager":
        nextRule = { type: "direct_manager", fallbackToCurrentDepartmentLeader: true };
        break;
      case "current_department_leader":
        nextRule = { type: "current_department_leader" };
        break;
      case "department_leader_by_depth":
        nextRule = { type: "department_leader_by_depth", targetDepth: 1 };
        break;
      case "reporting_chain":
        nextRule = { type: "reporting_chain", stopAtDepth: 1, includeDirectManager: true };
        break;
      case "position":
        nextRule = { type: "position", positionId: directory.positions[0]?.id ?? "" };
        break;
      case "role_line":
        nextRule = { type: "role_line", roleKey: directory.roles[0]?.key ?? "admin", selectionMode: "all" };
        break;
      case "specific_users":
        nextRule = { type: "specific_users", profileIds: [] };
        break;
    }
    updateSelectedNode({ assigneeRule: nextRule });
  };

  const toggleSpecificUser = (profileId: string) => {
    if (!selectedNode || selectedNode.assigneeRule?.type !== "specific_users") {
      return;
    }
    const current = selectedNode.assigneeRule.profileIds;
    const nextIds = current.includes(profileId)
      ? current.filter((id) => id !== profileId)
      : [...current, profileId];
    updateSelectedNode({
      assigneeRule: { type: "specific_users", profileIds: nextIds },
    });
  };

  const addConditionClause = () => {
    if (!selectedEdge) return;
    const defaultField = conditionFieldOptions[0]?.value ?? "urgency";
    const currentExpr = selectedEdge.condition ?? { logic: "and", clauses: [] };
    updateSelectedEdge({
      condition: {
        logic: currentExpr.logic ?? "and",
        clauses: [
          ...currentExpr.clauses,
          { field: defaultField, operator: "gte", value: "" },
        ],
      },
    });
  };

  const updateConditionClause = (index: number, patch: Partial<BpmConditionClause>) => {
    if (!selectedEdge?.condition) return;
    const nextClauses = selectedEdge.condition.clauses.map((c, idx) =>
      idx === index ? { ...c, ...patch } : c,
    );
    updateSelectedEdge({
      condition: {
        ...selectedEdge.condition,
        clauses: nextClauses,
      },
    });
  };

  const removeConditionClause = (index: number) => {
    if (!selectedEdge?.condition) return;
    const nextClauses = selectedEdge.condition.clauses.filter((_, idx) => idx !== index);
    updateSelectedEdge({
      condition: nextClauses.length > 0 ? { ...selectedEdge.condition, clauses: nextClauses } : undefined,
    });
  };

  // 业务表单字段编辑
  const addFormField = () => {
    const seq = fields.length + 1;
    setFields((prev) => [
      ...prev,
      {
        key: `field_${seq}`,
        label: `业务字段 ${seq}`,
        type: "text",
        required: false,
      },
    ]);
  };

  const updateFormField = (index: number, patch: Partial<WorkflowTemplateField>) => {
    setFields((prev) => prev.map((f, idx) => (idx === index ? { ...f, ...patch } : f)));
  };

  const removeFormField = (index: number) => {
    setFields((prev) => prev.filter((_, idx) => idx !== index));
  };

  const moveFormField = (index: number, delta: -1 | 1) => {
    setFields((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleSave = () => {
    setFeedback(null);
    startTransition(async () => {
      const graphPayload: BpmWorkflowGraph = {
        version: initialGraph.version ?? 1,
        nodes: domainNodes,
        edges: domainEdges,
      };
      const result = await saveWorkflowTemplateAction({
        templateId: mode === "edit" ? templateId : null,
        key: templateKey,
        name: templateName,
        description: templateDescription,
        flowMode,
        isActive,
        fields,
        workflowGraph: graphPayload,
      });

      if (!result.ok) {
        setFeedback({ type: "error", text: result.error });
        return;
      }

      setFeedback({ type: "success", text: "流程模板与 BPM 画布已保存发布。" });
      if (mode === "create") {
        router.push(`/admin/workflows/${result.templateId}`);
      } else {
        router.refresh();
      }
    });
  };

  const filteredProfiles = useMemo(() => {
    const keyword = userSearch.trim().toLowerCase();
    if (!keyword) return directory.profiles;
    return directory.profiles.filter((p) => {
      const deptName = directory.departments.find((d) => d.id === p.departmentId)?.name ?? "";
      return p.name.toLowerCase().includes(keyword) || deptName.toLowerCase().includes(keyword);
    });
  }, [directory.departments, directory.profiles, userSearch]);

  return (
    <div className="bpm-designer-shell">
      <header className="bpm-designer-toolbar">
        <div className="bpm-toolbar-left">
          <Link className="text-action" href="/admin/workflows">
            返回流程列表
          </Link>
          <div className="bpm-toolbar-title">
            <h1>{templateName || "未命名业务流程"}</h1>
            <small>
              标识：{templateKey || "待填写"} · {workflowFlowModeLabels[flowMode]} · 当前版本 v{initialVersion} · {domainNodes.length} 个节点 / {domainEdges.length} 条连线
            </small>
          </div>
        </div>

        <div className="bpm-toolbar-tabs" role="tablist" aria-label="流程设计视图切换">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "canvas"}
            className={activeTab === "canvas" ? "bpm-tab-btn is-active" : "bpm-tab-btn"}
            onClick={() => setActiveTab("canvas")}
          >
            图形流程画布
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "form"}
            className={activeTab === "form" ? "bpm-tab-btn is-active" : "bpm-tab-btn"}
            onClick={() => setActiveTab("form")}
          >
            业务表单字段（{fields.length}）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "meta"}
            className={activeTab === "meta" ? "bpm-tab-btn is-active" : "bpm-tab-btn"}
            onClick={() => setActiveTab("meta")}
          >
            基本信息
          </button>
        </div>

        <div className="bpm-toolbar-actions">
          {activeTab === "canvas" ? (
            <button type="button" className="secondary-btn" onClick={handleAutoLayout}>
              自动排版
            </button>
          ) : null}
          <button type="button" onClick={handleSave} disabled={isPending}>
            {isPending ? "保存中..." : "保存并发布流程"}
          </button>
        </div>
      </header>

      {feedback ? (
        <p className={feedback.type === "error" ? "form-error" : "form-success"} role="alert">
          {feedback.text}
        </p>
      ) : null}

      {flowMode === "free_flow" && activeTab === "canvas" ? (
        <p className="bpm-mode-banner" role="status">
          当前模板已配置为「自由流模式」：起草人发起时可自由编排审批节点（串行 / 并行 / 会签）与末尾抄送，勾选发布到门户首页时系统自动追加「OA 管理员确认发布」合规节点；下方画布仅作为默认兜底拓扑。可在「基本信息」中切换模式。
        </p>
      ) : null}

      {activeTab === "meta" ? (
        <section className="list-panel bpm-meta-panel">
          <h2>流程基本信息</h2>
          <div className="document-form bpm-inline-form">
            <label>
              <span>流程名称</span>
              <input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="例如：采购申请审批"
                required
              />
            </label>
            <label>
              <span>业务标识（小写字母、数字和下划线）</span>
              <input
                value={templateKey}
                onChange={(e) => setTemplateKey(e.target.value)}
                placeholder="例如：purchase_request"
                disabled={mode === "edit"}
              />
            </label>
            <label>
              <span>流程运行模式</span>
              <select
                value={flowMode}
                onChange={(e) => setFlowMode(e.target.value as WorkflowFlowMode)}
              >
                <option value="fixed">固定画布模式（严格按下方流程图与条件分支执行）</option>
                <option value="free_flow">自由流模式（起草人自选审批节点、模式、抄送与是否发布）</option>
              </select>
            </label>
            <label>
              <span>流程说明</span>
              <textarea
                rows={3}
                value={templateDescription}
                onChange={(e) => setTemplateDescription(e.target.value)}
                placeholder="简要说明适用场景、条件规则与审批流向"
              />
            </label>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                disabled={mode === "edit" && templateKey === "general_document"}
              />
              <span>启用该流程模板（启用后员工可在发起中心选用）</span>
            </label>
          </div>
        </section>
      ) : null}

      {activeTab === "form" ? (
        <section className="list-panel bpm-form-designer">
          <div className="org-section-header">
            <div>
              <h2>业务表单字段设计</h2>
              <p className="intro">
                表单字段将展示在发起页并写入 <code>form_data</code>，可直接用于流程图「条件分支」的自动路由判断。
              </p>
            </div>
            <button type="button" className="secondary-btn" onClick={addFormField}>
              + 添加表单字段
            </button>
          </div>

          {fields.length === 0 ? (
            <p className="empty-state">
              当前模板仅包含通用标题、正文与紧急程度；如需金额、天数、采购类别等业务字段，请点击右上角添加。
            </p>
          ) : (
            <div className="bpm-field-list">
              {fields.map((field, index) => (
                <div key={`${field.key}-${index}`} className="bpm-field-card">
                  <div className="bpm-field-grid">
                    <label>
                      <span>字段标识（英文）</span>
                      <input
                        value={field.key}
                        onChange={(e) => updateFormField(index, { key: e.target.value })}
                        placeholder="如 amount"
                      />
                    </label>
                    <label>
                      <span>显示名称（中文）</span>
                      <input
                        value={field.label}
                        onChange={(e) => updateFormField(index, { label: e.target.value })}
                        placeholder="如 采购金额（元）"
                      />
                    </label>
                    <label>
                      <span>字段类型</span>
                      <select
                        value={field.type}
                        onChange={(e) =>
                          updateFormField(index, { type: e.target.value as TemplateFieldType })
                        }
                      >
                        {(Object.keys(templateFieldTypeLabels) as TemplateFieldType[]).map((type) => (
                          <option key={type} value={type}>
                            {templateFieldTypeLabels[type]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>输入提示</span>
                      <input
                        value={field.placeholder ?? ""}
                        onChange={(e) => updateFormField(index, { placeholder: e.target.value })}
                        placeholder="选填"
                      />
                    </label>
                  </div>

                  {field.type === "select" ? (
                    <label className="bpm-field-options-input">
                      <span>下拉选项（用中文或英文逗号分隔）</span>
                      <input
                        value={(field.options ?? []).join("，")}
                        onChange={(e) =>
                          updateFormField(index, {
                            options: e.target.value
                              .split(/[,，]/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="例如：办公用品，IT设备，软件服务"
                      />
                    </label>
                  ) : null}

                  <div className="bpm-field-footer">
                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={Boolean(field.required)}
                        onChange={(e) => updateFormField(index, { required: e.target.checked })}
                      />
                      <span>必填字段</span>
                    </label>
                    <div className="bpm-field-actions">
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={index === 0}
                        onClick={() => moveFormField(index, -1)}
                      >
                        上移
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={index === fields.length - 1}
                        onClick={() => moveFormField(index, 1)}
                      >
                        下移
                      </button>
                      <button
                        type="button"
                        className="attachment-delete-btn"
                        onClick={() => removeFormField(index)}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {activeTab === "canvas" ? (
        <div className="bpm-canvas-workspace">
          {/* 左侧组件面板 */}
          <aside className="bpm-palette" aria-label="流程节点组件面板">
            <h2>节点组件</h2>
            <p className="bpm-palette-hint">点击添加节点到画布，拖动节点排版，从右侧圆点拉线连接下游节点。</p>
            <div className="bpm-palette-list">
              {PALETTE_ITEMS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  className="bpm-palette-item"
                  onClick={() => handleAddNode(item.type)}
                >
                  <strong>+ {item.title}</strong>
                  <small>{item.hint}</small>
                </button>
              ))}
            </div>
          </aside>

          {/* 中间 @xyflow/react 图形画布 */}
          <div className="bpm-canvas-stage" aria-label="BPM 图形化流程图画布">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={bpmNodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, node) => {
                setSelectedEdgeId(null);
                setSelectedNodeId(node.id);
              }}
              onEdgeClick={(_, edge) => {
                setSelectedNodeId(null);
                setSelectedEdgeId(edge.id);
              }}
              onPaneClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              deleteKeyCode={["Backspace", "Delete"]}
            >
              <Background gap={18} size={1} color="#e4e4e7" />
              <Controls showInteractive={false} />
              <MiniMap
                pannable
                zoomable
                nodeColor={(n) => {
                  const type = (n.data as { nodeType?: BpmNodeType })?.nodeType;
                  if (type === "approval") return "#2563eb";
                  if (type === "condition") return "#d97706";
                  if (type === "cc") return "#16a34a";
                  return "#a1a1aa";
                }}
              />
            </ReactFlow>
          </div>

          {/* 右侧属性抽屉 */}
          <aside className="bpm-inspector" aria-label="节点与连线属性配置">
            {selectedNode ? (
              <div className="bpm-inspector-body">
                <div className="bpm-inspector-head">
                  <div>
                    <h2>节点属性</h2>
                    <small>{bpmNodeTypeLabels[selectedNode.type]} · {selectedNode.id}</small>
                  </div>
                  {selectedNode.type !== "start" ? (
                    <button
                      type="button"
                      className="attachment-delete-btn"
                      onClick={deleteSelectedNode}
                    >
                      删除节点
                    </button>
                  ) : null}
                </div>

                <label>
                  <span>节点名称</span>
                  <input
                    value={selectedNode.name}
                    onChange={(e) => updateSelectedNode({ name: e.target.value })}
                  />
                </label>

                {selectedNode.type === "approval" ? (
                  <>
                    <label>
                      <span>多人审批模式（蓝凌标准）</span>
                      <select
                        value={selectedNode.approvalMode ?? "serial"}
                        onChange={(e) =>
                          updateSelectedNode({ approvalMode: e.target.value as BpmApprovalMode })
                        }
                      >
                        {(Object.keys(bpmApprovalModeLabels) as BpmApprovalMode[]).map((m) => (
                          <option key={m} value={m}>
                            {bpmApprovalModeLabels[m]}
                            {m === "serial"
                              ? "（按序逐级审批）"
                              : m === "parallel"
                                ? "（任一人通过即完成）"
                                : "（全部通过才完成）"}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      <span>空处理人策略</span>
                      <select
                        value={selectedNode.emptyAssigneeStrategy ?? "error"}
                        onChange={(e) =>
                          updateSelectedNode({
                            emptyAssigneeStrategy: e.target.value as BpmEmptyAssigneeStrategy,
                          })
                        }
                      >
                        {(Object.keys(EMPTY_STRATEGY_LABELS) as BpmEmptyAssigneeStrategy[]).map((s) => (
                          <option key={s} value={s}>
                            {EMPTY_STRATEGY_LABELS[s]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.allowSelfApprove)}
                        onChange={(e) =>
                          updateSelectedNode({ allowSelfApprove: e.target.checked })
                        }
                      />
                      <span>允许发起人本人审批该节点</span>
                    </label>
                  </>
                ) : null}

                {selectedNode.type === "approval" || selectedNode.type === "cc" ? (
                  <div className="bpm-rule-box">
                    <label>
                      <span>组织树寻人规则</span>
                      <select
                        value={selectedNode.assigneeRule?.type ?? "current_department_leader"}
                        onChange={(e) =>
                          changeRuleType(e.target.value as BpmAssigneeRule["type"])
                        }
                      >
                        {(Object.keys(bpmAssigneeRuleLabels) as BpmAssigneeRule["type"][]).map(
                          (ruleKey) => (
                            <option key={ruleKey} value={ruleKey}>
                              {bpmAssigneeRuleLabels[ruleKey]}
                            </option>
                          ),
                        )}
                      </select>
                    </label>

                    {selectedNode.assigneeRule?.type === "direct_manager" ? (
                      <label className="checkbox-inline">
                        <input
                          type="checkbox"
                          checked={
                            selectedNode.assigneeRule.fallbackToCurrentDepartmentLeader !== false
                          }
                          onChange={(e) =>
                            updateSelectedNode({
                              assigneeRule: {
                                type: "direct_manager",
                                fallbackToCurrentDepartmentLeader: e.target.checked,
                              },
                            })
                          }
                        />
                        <span>未设直属领导时自动回退至本部门负责人</span>
                      </label>
                    ) : null}

                    {selectedNode.assigneeRule?.type === "department_leader_by_depth" ? (
                      <label>
                        <span>组织树目标部门深度（1 = 一级部门）</span>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={selectedNode.assigneeRule.targetDepth}
                          onChange={(e) =>
                            updateSelectedNode({
                              assigneeRule: {
                                type: "department_leader_by_depth",
                                targetDepth: Math.max(1, Number(e.target.value) || 1),
                              },
                            })
                          }
                        />
                      </label>
                    ) : null}

                    {selectedNode.assigneeRule?.type === "reporting_chain" ? (
                      <>
                        <label>
                          <span>向上追溯终止层级深度（1 = 一级部门）</span>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={selectedNode.assigneeRule.stopAtDepth ?? 1}
                            onChange={(e) => {
                              const currentRule = selectedNode.assigneeRule;
                              if (!currentRule || currentRule.type !== "reporting_chain") return;
                              updateSelectedNode({
                                assigneeRule: {
                                  type: "reporting_chain",
                                  includeDirectManager: currentRule.includeDirectManager,
                                  stopAtDepth: Math.max(1, Number(e.target.value) || 1),
                                },
                              });
                            }}
                          />
                        </label>
                        <label className="checkbox-inline">
                          <input
                            type="checkbox"
                            checked={selectedNode.assigneeRule.includeDirectManager !== false}
                            onChange={(e) => {
                              const currentRule = selectedNode.assigneeRule;
                              if (!currentRule || currentRule.type !== "reporting_chain") return;
                              updateSelectedNode({
                                assigneeRule: {
                                  type: "reporting_chain",
                                  stopAtDepth: currentRule.stopAtDepth,
                                  includeDirectManager: e.target.checked,
                                },
                              });
                            }}
                          />
                          <span>包含发起人直属领导起步</span>
                        </label>
                      </>
                    ) : null}

                    {selectedNode.assigneeRule?.type === "position" ? (
                      <label>
                        <span>从组织树选择岗位</span>
                        <select
                          value={selectedNode.assigneeRule.positionId}
                          onChange={(e) =>
                            updateSelectedNode({
                              assigneeRule: { type: "position", positionId: e.target.value },
                            })
                          }
                        >
                          <option value="">请选择岗位</option>
                          {flatOrgNodes.map((org) => {
                            const deptPositions = directory.positions.filter(
                              (p) => p.departmentId === org.id,
                            );
                            if (deptPositions.length === 0) return null;
                            return (
                              <optgroup key={org.id} label={org.pathLabel}>
                                {deptPositions.map((pos) => (
                                  <option key={pos.id} value={pos.id}>
                                    {pos.name}
                                  </option>
                                ))}
                              </optgroup>
                            );
                          })}
                        </select>
                      </label>
                    ) : null}

                    {selectedNode.assigneeRule?.type === "role_line" ? (
                      <>
                        <label>
                          <span>选择业务角色线</span>
                          <select
                            value={selectedNode.assigneeRule.roleKey}
                            onChange={(e) => {
                              const currentRule = selectedNode.assigneeRule;
                              if (!currentRule || currentRule.type !== "role_line") return;
                              updateSelectedNode({
                                assigneeRule: {
                                  type: "role_line",
                                  roleKey: e.target.value,
                                  selectionMode: currentRule.selectionMode,
                                },
                              });
                            }}
                          >
                            {directory.roles.map((r) => (
                              <option key={r.key} value={r.key}>
                                {r.name}（{r.key}）
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <span>角色成员选取方式</span>
                          <select
                            value={selectedNode.assigneeRule.selectionMode ?? "all"}
                            onChange={(e) => {
                              const currentRule = selectedNode.assigneeRule;
                              if (!currentRule || currentRule.type !== "role_line") return;
                              updateSelectedNode({
                                assigneeRule: {
                                  type: "role_line",
                                  roleKey: currentRule.roleKey,
                                  selectionMode: e.target.value as "all" | "first",
                                },
                              });
                            }}
                          >
                            <option value="all">角色线下全部在职人员</option>
                            <option value="first">仅取首位在职人员</option>
                          </select>
                        </label>
                      </>
                    ) : null}

                    {selectedNode.assigneeRule?.type === "specific_users" ? (
                      <div className="bpm-org-user-picker">
                        <span>从组织树勾选人员</span>
                        <input
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="按姓名或部门筛选..."
                        />
                        <div className="bpm-org-user-list">
                          {filteredProfiles.map((profile) => {
                            const deptPath =
                              flatOrgNodes.find((o) => o.id === profile.departmentId)?.pathLabel ??
                              "未分配部门";
                            const checked =
                              selectedNode.assigneeRule?.type === "specific_users" &&
                              selectedNode.assigneeRule.profileIds.includes(profile.id);
                            return (
                              <label key={profile.id} className="bpm-org-user-row">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSpecificUser(profile.id)}
                                />
                                <span>
                                  <strong>{profile.name}</strong>
                                  <small>{deptPath}</small>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : selectedEdge ? (
              <div className="bpm-inspector-body">
                <div className="bpm-inspector-head">
                  <div>
                    <h2>连线属性</h2>
                    <small>
                      {selectedEdgeSourceNode?.name ?? selectedEdge.source} →{" "}
                      {domainNodes.find((n) => n.id === selectedEdge.target)?.name ??
                        selectedEdge.target}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="attachment-delete-btn"
                    onClick={deleteSelectedEdge}
                  >
                    删除连线
                  </button>
                </div>

                <label>
                  <span>连线显示标签</span>
                  <input
                    value={selectedEdge.label ?? ""}
                    onChange={(e) => updateSelectedEdge({ label: e.target.value })}
                    placeholder="例如：金额 ≥ 10000 元"
                  />
                </label>

                {selectedEdgeSourceNode?.type === "condition" ? (
                  <div className="bpm-condition-editor">
                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedEdge.isDefault)}
                        onChange={(e) => updateSelectedEdge({ isDefault: e.target.checked })}
                      />
                      <span>设为默认兜底分支（其他条件均不满足时命中）</span>
                    </label>

                    {!selectedEdge.isDefault ? (
                      <>
                        <div className="bpm-condition-header">
                          <select
                            value={selectedEdge.condition?.logic ?? "and"}
                            onChange={(e) =>
                              updateSelectedEdge({
                                condition: {
                                  logic: e.target.value as "and" | "or",
                                  clauses: selectedEdge.condition?.clauses ?? [],
                                },
                              })
                            }
                          >
                            <option value="and">同时满足以下全部条件（且）</option>
                            <option value="or">满足以下任一条件即可（或）</option>
                          </select>
                          <button
                            type="button"
                            className="secondary-btn"
                            onClick={addConditionClause}
                          >
                            + 条件
                          </button>
                        </div>

                        {(selectedEdge.condition?.clauses ?? []).map((clause, idx) => (
                          <div key={idx} className="bpm-clause-row">
                            <select
                              value={clause.field}
                              onChange={(e) =>
                                updateConditionClause(idx, { field: e.target.value })
                              }
                            >
                              {conditionFieldOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={clause.operator}
                              onChange={(e) =>
                                updateConditionClause(idx, {
                                  operator: e.target.value as BpmConditionOperator,
                                })
                              }
                            >
                              {(Object.keys(OPERATOR_LABELS) as BpmConditionOperator[]).map(
                                (op) => (
                                  <option key={op} value={op}>
                                    {OPERATOR_LABELS[op]}
                                  </option>
                                ),
                              )}
                            </select>
                            {clause.operator !== "is_empty" && clause.operator !== "not_empty" ? (
                              <input
                                value={
                                  Array.isArray(clause.value)
                                    ? clause.value.join(",")
                                    : String(clause.value ?? "")
                                }
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const val =
                                    clause.operator === "in" || clause.operator === "not_in"
                                      ? raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean)
                                      : raw;
                                  updateConditionClause(idx, { value: val });
                                }}
                                placeholder="目标比较值"
                              />
                            ) : null}
                            <button
                              type="button"
                              className="attachment-delete-btn"
                              onClick={() => removeConditionClause(idx)}
                            >
                              移除
                            </button>
                          </div>
                        ))}
                      </>
                    ) : null}
                  </div>
                ) : (
                  <p className="item-note">
                    从「条件分支」节点引出的连线可配置条件表达式；普通流转连线无需额外条件。
                  </p>
                )}
              </div>
            ) : (
              <div className="bpm-inspector-empty">
                <h2>属性配置抽屉</h2>
                <p className="empty-state">
                  点击画布中的任意节点可配置审批模式（串行/并行/会签）与组织树寻人规则；点击连线可配置分支标签与条件表达式。
                </p>
              </div>
            )}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
