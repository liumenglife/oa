import {
  approvalActionLabels,
  availableApprovalActions,
  documentStatusLabels,
  nextDocumentStatus,
} from "@/lib/approval";
import type { OaDocument } from "@/lib/documents";

type ApprovalPanelProps = {
  document: OaDocument;
};

export function ApprovalPanel({ document }: ApprovalPanelProps) {
  const actions = availableApprovalActions(document.status).filter(
    (action) => action !== "save_draft",
  );

  return (
    <aside className="approval-panel" aria-labelledby="approval-panel-title">
      <p className="eyebrow">Approval</p>
      <h2 id="approval-panel-title">审批处理</h2>
      <p>
        当前状态：<strong>{documentStatusLabels[document.status]}</strong>
      </p>
      <p>
        当前节点：<strong>{document.currentStep}</strong>
      </p>
      <label>
        审批意见
        <textarea placeholder="填写审批意见。页面为演示占位，不写入数据库。" rows={5} />
      </label>
      <div className="approval-actions">
        {actions.length > 0 ? (
          actions.map((action) => (
            <button key={action} type="button">
              {approvalActionLabels[action]} {"->"} {documentStatusLabels[nextDocumentStatus(document.status, action)]}
            </button>
          ))
        ) : (
          <p>当前状态只读，无可用审批动作。</p>
        )}
      </div>
    </aside>
  );
}
