import { redirect } from "next/navigation";
import { approveDocumentTaskAction, rejectDocumentTaskAction } from "@/lib/document-actions";
import type { DocumentDetail } from "@/lib/document-queries";

type ApprovalPanelProps = {
  document: DocumentDetail;
  error?: string;
};

export function ApprovalPanel({ document, error }: ApprovalPanelProps) {
  if (!document.canApprove || !document.currentTaskId) {
    return null;
  }
  const approveTask = async (formData: FormData) => {
    "use server";

    const result = await approveDocumentTaskAction(formData);
    if (!result.ok) {
      redirect(`/documents/${document.id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${document.id}`);
  };
  const rejectTask = async (formData: FormData) => {
    "use server";

    const result = await rejectDocumentTaskAction(formData);
    if (!result.ok) {
      redirect(`/documents/${document.id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${document.id}`);
  };

  return (
    <aside className="approval-panel" aria-labelledby="approval-panel-title">
      <h2 id="approval-panel-title">审批处理</h2>
      {error ? <p className="form-error" role="alert">审批处理失败：{error}</p> : null}
      <form className="approval-actions" action={approveTask}>
        <input type="hidden" name="taskId" value={document.currentTaskId} />
        <label>
          审批意见（通过时选填，驳回时必填）
          <textarea name="comment" placeholder="可填写审批意见，如“同意采购”；若驳回请填写驳回原因。" rows={3} />
        </label>
        <div className="form-actions">
          <button type="submit">通过</button>
          <button type="submit" formAction={rejectTask} className="danger-btn">
            退回起草节点
          </button>
        </div>
      </form>
    </aside>
  );
}
