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
  };
  const rejectTask = async (formData: FormData) => {
    "use server";

    const result = await rejectDocumentTaskAction(formData);
    if (!result.ok) {
      redirect(`/documents/${document.id}?error=${encodeURIComponent(result.error)}`);
    }
  };

  return (
    <aside className="approval-panel" aria-labelledby="approval-panel-title">
      <p className="eyebrow">Approval</p>
      <h2 id="approval-panel-title">审批处理</h2>
      {error ? <p className="form-error" role="alert">审批处理失败：{error}</p> : null}
      <div className="approval-actions">
        <form action={approveTask}>
          <input type="hidden" name="taskId" value={document.currentTaskId} />
          <button type="submit">通过</button>
        </form>
        <form action={rejectTask}>
          <input type="hidden" name="taskId" value={document.currentTaskId} />
          <label>
            驳回意见
            <textarea name="comment" placeholder="填写驳回原因，公文将回到起草。" rows={4} required />
          </label>
          <button type="submit">驳回到起草</button>
        </form>
      </div>
    </aside>
  );
}
