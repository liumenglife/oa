import { redirect } from "next/navigation";
import { PublishScopeFields } from "@/components/publish-scope-fields";
import { getCurrentSession } from "@/lib/auth";
import { ADMIN_PUBLISH_CONFIRM_NODE_ID } from "@/lib/bpm/free-flow";
import {
  approveDocumentTaskAction,
  rejectDocumentTaskAction,
  returnDocumentTaskAction,
  transferDocumentTaskAction,
} from "@/lib/document-actions";
import type { DocumentDetail } from "@/lib/document-queries";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import { resolveRedHeaderDefaults } from "@/lib/portal";
import { publishDocumentOnApproveAction } from "@/lib/portal-actions";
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
  const isAdminPublishConfirmNode =
    session.user?.role === "admin" &&
    document.currentTaskStepKey === ADMIN_PUBLISH_CONFIRM_NODE_ID;

  const flatOrgNodes = flattenOrgTree(buildOrgTree(directory.departments));
  const creatorProfile = directory.profiles.find((p) => p.id === document.creatorId);
  const creatorDept = directory.departments.find((d) => d.id === creatorProfile?.departmentId);
  const redHeaderDefaults = resolveRedHeaderDefaults(directory.departments, creatorDept?.name);
  const transferableProfiles = directory.profiles.filter(
    (p) => p.id !== currentProfileId && p.id !== document.creatorId,
  );
  const unassignedProfiles = transferableProfiles.filter(
    (p) => !p.departmentId || !flatOrgNodes.some((o) => o.id === p.departmentId),
  );
  const returnableNodes = document.returnableNodes ?? [];

  const approveTask = async (formData: FormData) => {
    "use server";

    if (isAdminPublishConfirmNode) {
      const publishResult = await publishDocumentOnApproveAction(formData);
      if (!publishResult.ok) {
        redirect(`/documents/${document.id}?error=${encodeURIComponent(publishResult.error)}`);
      }
      redirect(`/documents/${document.id}?published=1`);
    }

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
      <h2 id="approval-panel-title">
        {isAdminPublishConfirmNode ? "OA 管理员确认发布" : "审批处理"}
      </h2>
      {isAdminPublishConfirmNode ? (
        <p className="intro">
          请核定本公文的正式文号、发布栏目、可见组织范围与置顶标识。确认发布后将同步展示在企业门户首页（普通读者仅见正式发文与附件，不展示内部审批意见）。
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          审批处理失败：{error}
        </p>
      ) : null}

      <form className="approval-actions" action={approveTask}>
        <input type="hidden" name="documentId" value={document.id} />
        <input type="hidden" name="taskId" value={document.currentTaskId} />

        {isAdminPublishConfirmNode ? (
          <PublishScopeFields
            defaultCategory={document.publishConfig?.category ?? "notice"}
            defaultScopeType={document.publishConfig?.scopeType ?? "all"}
            defaultScopeDepartmentIds={document.publishConfig?.scopeDepartmentIds ?? []}
            defaultDocNumber={document.publishConfig?.docNumber ?? ""}
            defaultIsPinned={Boolean(document.publishConfig?.isPinned)}
            defaultCoverImageUrl={document.publishConfig?.coverImageUrl ?? ""}
            defaultHeaderOrgName={
              document.publishConfig?.headerOrgName || redHeaderDefaults.headerOrgName
            }
            defaultRecipientOrg={document.publishConfig?.recipientOrg ?? ""}
            defaultSignOrgName={
              document.publishConfig?.signOrgName || redHeaderDefaults.signOrgName
            }
            defaultIssueDate={
              document.publishConfig?.issueDate || redHeaderDefaults.issueDate
            }
            defaultPrintOrgName={
              document.publishConfig?.printOrgName || redHeaderDefaults.printOrgName
            }
            orgOptions={flatOrgNodes.map((o) => ({ id: o.id, pathLabel: o.pathLabel }))}
          />
        ) : null}

        <label>
          审批意见（{isAdminPublishConfirmNode ? "确认发布时选填" : "通过时选填"}，退回时必填）
          <textarea
            name="comment"
            placeholder={
              isAdminPublishConfirmNode
                ? "可填写核发说明，如“已核定文号并同意全集团发布”；若退回请填写退回原因。"
                : "可填写审批意见，如“同意采购”；若退回请填写退回原因。"
            }
            rows={3}
          />
        </label>

        <div className="approval-decision-bar">
          <button type="submit">
            {isAdminPublishConfirmNode ? "确认发布并终审通过" : "通过"}
          </button>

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
