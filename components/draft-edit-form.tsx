"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { FreeFlowBuilder } from "@/components/free-flow-builder";
import { WordRichEditor } from "@/components/word-rich-editor";
import type { FreeFlowPlanConfig } from "@/lib/bpm/free-flow";
import type { OrgDirectorySnapshot } from "@/lib/bpm/types";
import { saveDocumentDraftAction } from "@/lib/document-actions";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import { resolveRedHeaderDefaults } from "@/lib/portal";
import { isRichTextEmpty } from "@/lib/rich-text";
import type { WorkflowTemplateField } from "@/lib/workflow-templates";

const urgencyOptions = Object.entries(urgencyLabels) as [DocumentUrgency, string][];

type DraftEditFormProps = {
  documentId: string;
  templateKey?: string;
  templateName?: string;
  templateFields?: WorkflowTemplateField[];
  initialTitle: string;
  initialBody: string;
  initialUrgency: DocumentUrgency;
  initialFormData?: Record<string, unknown>;
  isFreeFlowDraft: boolean;
  initialFreeFlowPlan?: FreeFlowPlanConfig | null;
  orgDirectory?: OrgDirectorySnapshot | null;
  creatorId: string;
};

export function DraftEditForm({
  documentId,
  templateKey,
  templateName,
  templateFields,
  initialTitle,
  initialBody,
  initialUrgency,
  initialFormData,
  isFreeFlowDraft,
  initialFreeFlowPlan,
  orgDirectory,
  creatorId,
}: DraftEditFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState(initialTitle);
  const [bodyHtml, setBodyHtml] = useState(initialBody);
  const [urgency, setUrgency] = useState<DocumentUrgency>(initialUrgency);
  const [customValues, setCustomValues] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    if (templateFields && initialFormData) {
      for (const field of templateFields) {
        const val = initialFormData[field.key];
        if (val !== undefined && val !== null) {
          out[field.key] = String(val);
        }
      }
    }
    return out;
  });
  const [freeFlowPlan, setFreeFlowPlan] = useState<FreeFlowPlanConfig | null>(
    initialFreeFlowPlan ?? null,
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [savedOk, setSavedOk] = useState(false);

  const redHeaderDefaults = useMemo(() => {
    const depts = orgDirectory?.departments ?? [];
    const creator = orgDirectory?.profiles.find((p) => p.id === creatorId);
    const dept = depts.find((d) => d.id === creator?.departmentId);
    return resolveRedHeaderDefaults(depts, dept?.name);
  }, [creatorId, orgDirectory]);

  const showRedHeaderPaper = Boolean(
    isFreeFlowDraft &&
      freeFlowPlan?.publishConfig.shouldPublish &&
      freeFlowPlan.publishConfig.category === "red_header",
  );

  const updatePublishField = (patch: Partial<FreeFlowPlanConfig["publishConfig"]>) => {
    setFreeFlowPlan((prev) =>
      prev
        ? {
            ...prev,
            publishConfig: {
              ...prev.publishConfig,
              ...patch,
            },
          }
        : prev,
    );
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage("");
    setSavedOk(false);

    if (!title.trim()) {
      setErrorMessage("公文标题不能为空（已编辑内容均已保留）");
      return;
    }
    if (!bodyHtml.trim() || isRichTextEmpty(bodyHtml)) {
      setErrorMessage("公文正文不能为空");
      return;
    }

    const formData = new FormData();
    formData.set("documentId", documentId);
    if (templateKey) {
      formData.set("templateKey", templateKey);
    }
    formData.set("title", title.trim());
    formData.set("body", bodyHtml);
    formData.set("urgency", urgency);

    if (templateFields && templateFields.length > 0) {
      const nextFormData: Record<string, unknown> = {};
      for (const field of templateFields) {
        const raw = customValues[field.key];
        if (raw !== undefined && raw.trim() !== "") {
          if (field.type === "number") {
            const parsed = Number(raw);
            nextFormData[field.key] = Number.isFinite(parsed) ? parsed : raw.trim();
          } else {
            nextFormData[field.key] = raw.trim();
          }
        }
      }
      formData.set("formDataJson", JSON.stringify(nextFormData));
    }

    if (isFreeFlowDraft && freeFlowPlan) {
      formData.set("freeFlowPlanJson", JSON.stringify(freeFlowPlan));
    }

    startTransition(async () => {
      const result = await saveDocumentDraftAction(formData);
      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }
      setSavedOk(true);
      router.refresh();
    });
  };

  return (
    <form className="document-form" onSubmit={handleSubmit} noValidate>
      {errorMessage ? (
        <p className="form-error" role="alert">
          保存修改失败：{errorMessage}
        </p>
      ) : null}
      {savedOk ? (
        <p className="form-success" role="status">
          草稿内容已更新。你可以继续上传附件或点击右上角「提交审批」。
        </p>
      ) : null}

      <label>
        <span>公文标题</span>
        <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>

      {templateFields && templateFields.length > 0 ? (
        <div className="composer-dynamic-fields">
          <h3>{templateName ?? "业务表单"} · 业务字段</h3>
          <div className="composer-field-grid">
            {templateFields.map((field) => (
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
                    value={customValues[field.key] ?? ""}
                    onChange={(e) =>
                      setCustomValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    rows={3}
                    required={field.required}
                  />
                ) : (
                  <input
                    type={
                      field.type === "number"
                        ? "number"
                        : field.type === "date"
                          ? "date"
                          : "text"
                    }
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
            : "公文正文（Word 所见即所得）"}
        </span>
        <WordRichEditor
          name="body"
          defaultValue={initialBody}
          onChangeHtml={setBodyHtml}
          label="公文正文"
          redHeaderLayout={
            showRedHeaderPaper && freeFlowPlan
              ? {
                  headerOrgName:
                    freeFlowPlan.publishConfig.headerOrgName || redHeaderDefaults.headerOrgName,
                  docNumber: freeFlowPlan.publishConfig.docNumber ?? "",
                  title,
                  recipientOrg: freeFlowPlan.publishConfig.recipientOrg ?? "",
                  signOrgName:
                    freeFlowPlan.publishConfig.signOrgName || redHeaderDefaults.signOrgName,
                  issueDate: freeFlowPlan.publishConfig.issueDate || redHeaderDefaults.issueDate,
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

      {isFreeFlowDraft && orgDirectory && freeFlowPlan ? (
        <FreeFlowBuilder
          value={freeFlowPlan}
          onChange={setFreeFlowPlan}
          directory={orgDirectory}
          creatorId={creatorId}
        />
      ) : null}

      <div className="form-actions">
        <button type="submit" disabled={isPending}>
          {isPending ? "正在保存修改…" : "保存修改"}
        </button>
      </div>
    </form>
  );
}
