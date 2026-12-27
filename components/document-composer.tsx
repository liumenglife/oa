"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { FreeFlowBuilder } from "@/components/free-flow-builder";
import { WordRichEditor } from "@/components/word-rich-editor";
import { previewWorkflowRoute } from "@/lib/bpm/engine";
import {
  compileFreeFlowToWorkflowGraph,
  createDefaultPublishConfig,
  type FreeFlowPlanConfig,
} from "@/lib/bpm/free-flow";
import {
  bpmApprovalModeLabels,
  bpmNodeTypeLabels,
  type OrgDirectorySnapshot,
} from "@/lib/bpm/types";
import { saveDocumentDraftAction } from "@/lib/document-actions";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import { resolveRedHeaderDefaults } from "@/lib/portal";
import { isRichTextEmpty } from "@/lib/rich-text";
import { workflowFlowModeLabels, type WorkflowTemplateRecord } from "@/lib/workflow-templates";

const urgencyOptions = Object.entries(urgencyLabels) as [DocumentUrgency, string][];

type DocumentComposerProps = {
  templates: WorkflowTemplateRecord[];
  directory: OrgDirectorySnapshot;
  creatorId: string;
  error?: string;
  action: (formData: FormData) => Promise<void>;
};

function buildInitialFreeFlowPlan(
  directory: OrgDirectorySnapshot,
  creatorId: string,
): FreeFlowPlanConfig {
  const creator = directory.profiles.find((p) => p.id === creatorId);
  const dept = directory.departments.find((d) => d.id === creator?.departmentId);
  const suggestedLeaderId =
    dept?.managerId && dept.managerId !== creatorId
      ? dept.managerId
      : creator?.directManagerId && creator.directManagerId !== creatorId
        ? creator.directManagerId
        : "";

  return {
    steps: [
      {
        id: "step_1",
        name: "部门主管审批",
        approvalMode: "serial",
        assigneeIds: suggestedLeaderId ? [suggestedLeaderId] : [],
      },
    ],
    enableCc: false,
    ccRecipientIds: [],
    publishConfig: createDefaultPublishConfig(),
  };
}

export function DocumentComposer({
  templates,
  directory,
  creatorId,
  error,
  action,
}: DocumentComposerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const defaultTemplate =
    templates.find((t) => t.key === "general_document") ?? templates[0];

  const [selectedKey, setSelectedKey] = useState(defaultTemplate?.key ?? "general_document");
  const [title, setTitle] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [urgency, setUrgency] = useState<DocumentUrgency>("normal");
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [freeFlowPlan, setFreeFlowPlan] = useState<FreeFlowPlanConfig>(() =>
    buildInitialFreeFlowPlan(directory, creatorId),
  );
  const [submitError, setSubmitError] = useState(error ?? "");

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.key === selectedKey) ?? defaultTemplate,
    [defaultTemplate, selectedKey, templates],
  );

  const isFreeFlow = selectedTemplate?.flowMode === "free_flow";

  const redHeaderDefaults = useMemo(() => {
    const creator = directory.profiles.find((p) => p.id === creatorId);
    const dept = directory.departments.find((d) => d.id === creator?.departmentId);
    return resolveRedHeaderDefaults(directory.departments, dept?.name);
  }, [creatorId, directory.departments, directory.profiles]);

  const showRedHeaderPaper =
    isFreeFlow &&
    freeFlowPlan.publishConfig.shouldPublish &&
    freeFlowPlan.publishConfig.category === "red_header";

  const normalizedFormData = useMemo(() => {
    if (!selectedTemplate) return {};
    const out: Record<string, unknown> = {};
    for (const field of selectedTemplate.fields) {
      const raw = customValues[field.key];
      if (raw === undefined || raw === "") {
        continue;
      }
      if (field.type === "number") {
        const parsed = Number(raw);
        out[field.key] = Number.isFinite(parsed) ? parsed : raw;
      } else {
        out[field.key] = raw;
      }
    }
    return out;
  }, [customValues, selectedTemplate]);

  const { routePreview, previewError } = useMemo(() => {
    if (!selectedTemplate) {
      return { routePreview: [], previewError: "" };
    }
    try {
      const graphToPreview = isFreeFlow
        ? compileFreeFlowToWorkflowGraph(freeFlowPlan)
        : selectedTemplate.workflowGraph;

      const steps = previewWorkflowRoute(graphToPreview, {
        documentId: "preview",
        title: title || "新单据",
        urgency,
        creatorId,
        formData: normalizedFormData,
        directory,
      });
      return { routePreview: steps, previewError: "" };
    } catch (err) {
      return {
        routePreview: [],
        previewError: err instanceof Error ? err.message : "请完善审批节点配置",
      };
    }
  }, [
    creatorId,
    directory,
    freeFlowPlan,
    isFreeFlow,
    normalizedFormData,
    selectedTemplate,
    title,
    urgency,
  ]);

  const handleSelectTemplate = (key: string) => {
    setSelectedKey(key);
    setCustomValues({});
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError("");

    if (!title.trim()) {
      setSubmitError("公文标题不能为空（已填写的正文与审批配置均已保留）");
      return;
    }
    if (!bodyHtml.trim() || isRichTextEmpty(bodyHtml)) {
      setSubmitError("公文正文不能为空（请填写正文内容后再保存）");
      return;
    }

    const formData = new FormData();
    formData.set("templateKey", selectedTemplate?.key ?? "general_document");
    formData.set(
      "formDataJson",
      Object.keys(normalizedFormData).length > 0 ? JSON.stringify(normalizedFormData) : "",
    );
    formData.set("freeFlowPlanJson", isFreeFlow ? JSON.stringify(freeFlowPlan) : "");
    formData.set("title", title.trim());
    formData.set("body", bodyHtml);
    formData.set("urgency", urgency);

    startTransition(async () => {
      const result = await saveDocumentDraftAction(formData);
      if (!result.ok) {
        setSubmitError(result.error);
        return;
      }
      router.push(`/documents/${result.documentId}?saved=1`);
    });
  };

  const updatePublishField = (patch: Partial<FreeFlowPlanConfig["publishConfig"]>) => {
    setFreeFlowPlan((prev) => ({
      ...prev,
      publishConfig: {
        ...prev.publishConfig,
        ...patch,
      },
    }));
  };

  return (
    <div className="composer-layout">
      <div className="composer-main">
        {templates.length > 1 ? (
          <section className="list-panel composer-template-bar" aria-label="选择业务流程模板">
            <h2>选择业务流程</h2>
            <div className="template-card-grid">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={
                    tpl.key === selectedKey
                      ? "template-select-card is-selected"
                      : "template-select-card"
                  }
                  onClick={() => handleSelectTemplate(tpl.key)}
                >
                  <div className="template-select-card-head">
                    <strong>{tpl.name}</strong>
                    <span
                      className={
                        tpl.flowMode === "free_flow"
                          ? "badge badge-accent"
                          : "badge badge-neutral"
                      }
                    >
                      {workflowFlowModeLabels[tpl.flowMode]}
                    </span>
                  </div>
                  <p>{tpl.description || "标准 BPM 审批流模板"}</p>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <form className="document-form" action={action} onSubmit={handleSubmit} noValidate>
          <input type="hidden" name="templateKey" value={selectedTemplate?.key ?? "general_document"} />
          <input
            type="hidden"
            name="formDataJson"
            value={
              Object.keys(normalizedFormData).length > 0
                ? JSON.stringify(normalizedFormData)
                : ""
            }
          />
          <input
            type="hidden"
            name="freeFlowPlanJson"
            value={isFreeFlow ? JSON.stringify(freeFlowPlan) : ""}
          />

          {submitError ? (
            <p className="form-error" role="alert">
              保存草稿失败：{submitError}
            </p>
          ) : null}

          <label>
            <span>公文 / 申请标题</span>
            <input
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                selectedTemplate?.key === "purchase_request"
                  ? "例如：关于研发中心采购 5 台工作站的申请"
                  : selectedTemplate?.key === "leave_request"
                    ? "例如：个人年假申请（3天）"
                    : "例如：关于发布 2026 年度流程管理规范的通知"
              }
            />
          </label>

          {selectedTemplate && selectedTemplate.fields.length > 0 ? (
            <div className="composer-dynamic-fields">
              <h3>{selectedTemplate.name} · 业务表单字段</h3>
              <div className="composer-field-grid">
                {selectedTemplate.fields.map((field) => (
                  <label
                    key={field.key}
                    className={field.type === "textarea" ? "composer-field-full" : undefined}
                  >
                    <span>
                      {field.label}
                      {field.required ? " *" : ""}
                    </span>
                    {field.type === "select" ? (
                      <select
                        value={customValues[field.key] ?? ""}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        required={field.required}
                      >
                        <option value="">请选择</option>
                        {(field.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : field.type === "textarea" ? (
                      <textarea
                        rows={3}
                        value={customValues[field.key] ?? ""}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder}
                        required={field.required}
                      />
                    ) : (
                      <input
                        type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                        step={field.type === "number" ? "any" : undefined}
                        value={customValues[field.key] ?? ""}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder}
                        required={field.required}
                      />
                    )}
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <div className="editor-field-block">
            <span className="editor-field-label">
              {showRedHeaderPaper
                ? "红头文件所见即所得排版编辑区（与最终发布效果 1:1 一致）"
                : "公文正文 / 事由说明（Word 所见即所得）"}
            </span>
            <WordRichEditor
              name="body"
              label="公文正文 / 事由说明"
              onChangeHtml={setBodyHtml}
              placeholder="在此撰写公文正文或申请事由，支持字体字号、公文红字、首行缩进两字与 Word 表格排版"
              redHeaderLayout={
                showRedHeaderPaper
                  ? {
                      headerOrgName:
                        freeFlowPlan.publishConfig.headerOrgName || redHeaderDefaults.headerOrgName,
                      docNumber: freeFlowPlan.publishConfig.docNumber ?? "",
                      title,
                      recipientOrg: freeFlowPlan.publishConfig.recipientOrg ?? "",
                      signOrgName:
                        freeFlowPlan.publishConfig.signOrgName || redHeaderDefaults.signOrgName,
                      issueDate:
                        freeFlowPlan.publishConfig.issueDate || redHeaderDefaults.issueDate,
                      printOrgName:
                        freeFlowPlan.publishConfig.printOrgName || redHeaderDefaults.printOrgName,
                      onHeaderOrgNameChange: (v) => updatePublishField({ headerOrgName: v }),
                      onDocNumberChange: (v) => updatePublishField({ docNumber: v }),
                      onTitleChange: setTitle,
                      onRecipientOrgChange: (v) => updatePublishField({ recipientOrg: v }),
                      onSignOrgNameChange: (v) => updatePublishField({ signOrgName: v }),
                      onIssueDateChange: (v) => updatePublishField({ issueDate: v }),
                      onPrintOrgNameChange: (v) => updatePublishField({ printOrgName: v }),
                    }
                  : null
              }
            />
          </div>

          <label>
            <span>紧急程度</span>
            <select
              name="urgency"
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as DocumentUrgency)}
            >
              {urgencyOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          {isFreeFlow ? (
            <FreeFlowBuilder
              value={freeFlowPlan}
              onChange={setFreeFlowPlan}
              directory={directory}
              creatorId={creatorId}
            />
          ) : null}

          <div className="attachment-placeholder">
            <strong>附件说明</strong>
            <p>点击「保存草稿并继续」后将自动跳转至公文详情页，可在详情页上传附件并一键提交审批。</p>
          </div>

          {submitError ? (
            <p className="form-error" role="alert">
              保存草稿失败：{submitError}
            </p>
          ) : null}

          <div className="form-actions">
            <button type="submit" disabled={isPending}>
              {isPending ? "正在保存草稿…" : "保存草稿并继续"}
            </button>
            <Link className="text-action" href="/documents/drafts">
              返回草稿箱
            </Link>
          </div>
        </form>
      </div>

      <aside className="list-panel composer-preview" aria-labelledby="route-preview-title">
        <div className="composer-preview-head">
          <h2 id="route-preview-title">实时审批链预览</h2>
          <small>
            {isFreeFlow
              ? "依据你自由编排的节点、抄送与发布配置实时生成"
              : "依据组织树与当前表单数值实时动态推演"}
          </small>
        </div>

        {previewError ? (
          <p className="item-note" role="status">
            {previewError}
          </p>
        ) : (
          <ol className="route-preview-list">
            {routePreview.map((step, idx) => (
              <li key={`${step.nodeId}-${idx}`} className={`route-preview-item type-${step.nodeType}`}>
                <div className="route-preview-title">
                  <strong>{step.nodeName}</strong>
                  <span className="badge badge-neutral">{bpmNodeTypeLabels[step.nodeType]}</span>
                  {step.approvalMode ? (
                    <span className="badge badge-accent">
                      {bpmApprovalModeLabels[step.approvalMode]}
                    </span>
                  ) : null}
                </div>
                {step.assigneeNames.length > 0 ? (
                  <p className="route-preview-assignees">
                    {step.nodeType === "cc" ? "抄送对象" : "预计处理人"}：{step.assigneeNames.join("、")}
                  </p>
                ) : null}
                {step.note ? <small className="route-preview-note">{step.note}</small> : null}
              </li>
            ))}
          </ol>
        )}
      </aside>
    </div>
  );
}
