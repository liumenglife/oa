import { redirect } from "next/navigation";
import { addDocumentCcAction, markDocumentCcReadAction } from "@/lib/document-actions";
import type { DocumentDetail } from "@/lib/document-queries";
import { buildOrgTree, flattenOrgTree } from "@/lib/org-tree";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadOrgDirectory } from "@/lib/workflow-templates";

type DocumentCcPanelProps = {
  document: DocumentDetail;
  currentProfileId: string;
  isAdmin: boolean;
  ccNotice?: string;
  ccError?: string;
};

export async function DocumentCcPanel({
  document,
  currentProfileId,
  isAdmin,
  ccNotice,
  ccError,
}: DocumentCcPanelProps) {
  if (document.status === "draft" || document.status === "withdrawn") {
    return null;
  }

  const canAddCc = Boolean(document.canAddCc || isAdmin);
  const ccRecipients = document.ccRecipients ?? [];
  const existingRecipientIds = new Set(ccRecipients.map((item) => item.recipientId));
  const myCcRecord = ccRecipients.find((item) => item.recipientId === currentProfileId);

  const directory = canAddCc
    ? await loadOrgDirectory(await createSupabaseServerClient()).catch(() => ({
        departments: [],
        positions: [],
        profiles: [],
        roles: [],
      }))
    : { departments: [], positions: [], profiles: [], roles: [] };

  const flatOrgNodes = flattenOrgTree(buildOrgTree(directory.departments));
  const candidateProfiles = directory.profiles.filter(
    (profile) => !existingRecipientIds.has(profile.id) && profile.id !== document.creatorId,
  );
  const unassignedCandidates = candidateProfiles.filter(
    (profile) => !profile.departmentId || !flatOrgNodes.some((org) => org.id === profile.departmentId),
  );

  const handleMarkRead = async (formData: FormData) => {
    "use server";

    const result = await markDocumentCcReadAction(formData);
    if (!result.ok) {
      redirect(`/documents/${document.id}?ccError=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${document.id}?ccNotice=read`);
  };

  const handleAddCc = async (formData: FormData) => {
    "use server";

    const result = await addDocumentCcAction(formData);
    if (!result.ok) {
      redirect(`/documents/${document.id}?ccError=${encodeURIComponent(result.error)}`);
    }
    redirect(`/documents/${document.id}?ccNotice=added`);
  };

  if (ccRecipients.length === 0 && !canAddCc) {
    return null;
  }

  return (
    <section className="list-panel cc-panel" aria-labelledby="cc-panel-title">
      <div className="cc-panel-header">
        <div>
          <h2 id="cc-panel-title">抄送人员（{ccRecipients.length}）</h2>
          <small>抄送人员可只读查看公文正文、附件、流程图与执行轨迹，不参与审批决策。</small>
        </div>

        {myCcRecord && !myCcRecord.read ? (
          <form action={handleMarkRead}>
            <input type="hidden" name="documentId" value={document.id} />
            <button type="submit" className="inline-action-btn">
              标记已阅
            </button>
          </form>
        ) : myCcRecord?.read ? (
          <span className="badge badge-success">您已阅知</span>
        ) : null}
      </div>

      {ccNotice === "added" ? (
        <p className="form-success" role="status">
          已成功追加抄送并向接收人发送站内通知。
        </p>
      ) : null}
      {ccNotice === "read" ? (
        <p className="form-success" role="status">
          已标记为已阅。
        </p>
      ) : null}
      {ccError ? (
        <p className="form-error" role="alert">
          抄送操作失败：{ccError}
        </p>
      ) : null}

      {ccRecipients.length > 0 ? (
        <ul className="cc-chip-list">
          {ccRecipients.map((item) => (
            <li key={item.id} className="cc-chip-item">
              <strong>{item.recipientName}</strong>
              <span className="badge badge-neutral">
                {item.source === "workflow" ? "流程自动抄送" : "手动抄送"}
              </span>
              <span className={item.read ? "badge badge-success" : "badge badge-warning"}>
                {item.read ? "已阅" : "未阅"}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-state">当前暂无抄送人员。</p>
      )}

      {canAddCc && candidateProfiles.length > 0 ? (
        <details className="cc-add-details">
          <summary>按组织树手动追加抄送人</summary>
          <form className="cc-add-form" action={handleAddCc}>
            <input type="hidden" name="documentId" value={document.id} />
            <div className="cc-org-groups">
              {flatOrgNodes.map((org) => {
                const members = candidateProfiles.filter((p) => p.departmentId === org.id);
                if (members.length === 0) return null;
                return (
                  <div key={org.id} className="cc-org-group">
                    <span className="cc-org-group-label">{org.pathLabel}</span>
                    <div className="checkbox-group">
                      {members.map((member) => (
                        <label key={member.id}>
                          <input type="checkbox" name="recipientIds" value={member.id} />
                          <span>{member.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
              {unassignedCandidates.length > 0 ? (
                <div className="cc-org-group">
                  <span className="cc-org-group-label">未分配部门</span>
                  <div className="checkbox-group">
                    {unassignedCandidates.map((member) => (
                      <label key={member.id}>
                        <input type="checkbox" name="recipientIds" value={member.id} />
                        <span>{member.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="form-actions">
              <button type="submit" className="secondary-btn">
                确认追加抄送
              </button>
            </div>
          </form>
        </details>
      ) : null}
    </section>
  );
}
