import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import {
  approveDocumentTaskAction,
  rejectDocumentTaskAction,
  returnDocumentTaskAction,
  transferDocumentTaskAction,
} from "@/lib/document-actions";
import type { DocumentDetail } from "@/lib/document-queries";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

type ApprovalPanelProps = {
  document: DocumentDetail;
  error?: string;
};

export async function ApprovalPanel({ document, error }: ApprovalPanelProps) {
  if (!document.canApprove || !document.currentTaskId) {
    return null;
  }

  const [session, directory] = await Promise.all([
    getCurrentSession(),
    loadOrgDirectory(await createSupabaseServerClient()).catch(() => ({
      departments: [],
      positions: [],
      profiles: [],
      roles: [],
    })),
  ]);

  const currentProfileId = session.user?.id ?? "";
  const flatOrgNodes = flattenOrgTree(buildOrgTree(directory.departments));
  const transferableProfiles = directory.profiles.filter(
    (p) => p.id !== currentProfileId && p.id !== document.creatorId,
  );
  const unassignedProfiles = transferableProfiles.filter(
    (p) => !p.departmentId || !flatOrgNodes.some((o) => o.id === p.departmentId),
  );
  const returnableNodes = document.returnableNodes ?? [];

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

    const targetNodeId = String(formData.get("targetNodeId") ?? "start").trim();
    if (targetNodeId && targetNodeId !== "start") {
      const returnResult = await returnDocumentTaskAction(formData);
      if (!returnResult.ok) {
        redirect(`/documents/${document.id}?error=${encodeURIComponent(returnResult.error)}`);
      }
      redirect(`/documents/${document.id}`);
    }

    const result = await rejectDocumentTaskAction(formData);
    if (!result.ok) {
      redirect(`/documents/${document.id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${document.id}`);
  };

  const transferTask = async (formData: FormData) => {
    "use server";

    const result = await transferDocumentTaskAction(formData);
    if (!result.ok) {
      redirect(`/documents/${document.id}?error=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${document.id}`);
  };

  return (
    <aside className="approval-panel" aria-labelledby="approval-panel-title">
      <h2 id="approval-panel-title">审批处理</h2>
      {error ? (
        <p className="form-error" role="alert">
          审批处理失败：{error}
        </p>
      ) : null}

      <form className="approval-actions" action={approveTask}>
        <input type="hidden" name="taskId" value={document.currentTaskId} />
        <label>
          审批意见（通过时选填，退回时必填）
          <textarea
            name="comment"
            placeholder="可填写审批意见，如“同意采购”；若退回请填写退回原因。"
            rows={3}
          />
        </label>

        <div className="approval-decision-bar">
          <button type="submit">通过</button>

          <div className="approval-return-group">
            <select
              name="targetNodeId"
              defaultValue="start"
              aria-label="选择退回目标节点"
            >
              <option value="start">退回目标：起草节点（修改重提）</option>
              {returnableNodes.map((node) => (
                <option key={node.nodeId} value={node.nodeId}>
                  退回目标：{node.nodeName}（重审）
                </option>
              ))}
            </select>
            <button type="submit" formAction={rejectTask} className="danger-btn">
              {returnableNodes.length > 0 ? "退回所选节点" : "退回起草节点"}
            </button>
          </div>
        </div>
      </form>

      {transferableProfiles.length > 0 ? (
        <details className="approval-transfer-box">
          <summary>转办 / 委派给组织内其他同事处理</summary>
          <form className="approval-transfer-form" action={transferTask}>
            <input type="hidden" name="taskId" value={document.currentTaskId} />
            <label>
              <span>选择接收人（按组织树分组）</span>
              <select name="newAssigneeId" defaultValue="" required>
                <option value="">请选择接收人</option>
                {flatOrgNodes.map((org) => {
                  const members = transferableProfiles.filter((p) => p.departmentId === org.id);
                  if (members.length === 0) return null;
                  return (
                    <optgroup key={org.id} label={org.pathLabel}>
                      {members.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
                {unassignedProfiles.length > 0 ? (
                  <optgroup label="未分配部门">
                    {unassignedProfiles.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            </label>
            <label>
              <span>转办说明（选填）</span>
              <input name="comment" placeholder="例如：由相关负责人协助审核技术方案" />
            </label>
            <div className="form-actions">
              <button type="submit" className="secondary-btn">
                确认转办
              </button>
            </div>
          </form>
        </details>
      ) : null}
    </aside>
  );
}
