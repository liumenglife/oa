"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { SealStampSvg } from "@/components/seal-stamp-svg";
import { applySealToDocumentAction, revokeSealUsageAction } from "@/lib/seal-actions";
import { sealTypeLabels, type OrgSealItem, type SealUsageItem } from "@/lib/seals";

type DocumentSealPanelProps = {
  documentId: string;
  canApply: boolean;
  currentProfileId: string;
  isSealManager: boolean;
  availableSeals: OrgSealItem[];
  usages: SealUsageItem[];
};

export function DocumentSealPanel({
  documentId,
  canApply,
  currentProfileId,
  isSealManager,
  availableSeals,
  usages,
}: DocumentSealPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedSealId, setSelectedSealId] = useState(availableSeals[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");

  const activeUsages = usages.filter((u) => u.status === "applied");
  const selectedSeal = availableSeals.find((s) => s.id === selectedSealId) ?? null;

  if (!canApply && usages.length === 0) {
    return null;
  }

  function handleApply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg("");
    setNoticeMsg("");
    if (!selectedSealId) {
      setErrorMsg("请先选择一枚要加盖的电子印章");
      return;
    }

    const fd = new FormData();
    fd.set("documentId", documentId);
    fd.set("sealId", selectedSealId);
    fd.set("reason", reason.trim());

    startTransition(async () => {
      const res = await applySealToDocumentAction(fd);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setReason("");
      setNoticeMsg(res.message ?? "印章已成功加盖。");
      router.refresh();
    });
  }

  function handleRevoke(usageId: string) {
    setErrorMsg("");
    setNoticeMsg("");
    const fd = new FormData();
    fd.set("usageId", usageId);
    fd.set("documentId", documentId);

    startTransition(async () => {
      const res = await revokeSealUsageAction(fd);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setNoticeMsg(res.message ?? "用印记录已撤销。");
      router.refresh();
    });
  }

  return (
    <section className="list-panel" aria-labelledby="document-seal-panel-title">
      <div className="filter-panel-head">
        <div>
          <h2 id="document-seal-panel-title">
            电子印章与用印存证（生效中{" "}
            <span className="tabular-nums">{activeUsages.length}</span> 枚）
          </h2>
          <small className="filter-summary-note">
            加盖印章后自动留存防篡改印章快照与用印台账，并同步写入审计日志。
          </small>
        </div>
      </div>

      {errorMsg ? (
        <p className="form-error" role="alert">
          用印失败：{errorMsg}
        </p>
      ) : null}
      {noticeMsg ? (
        <p className="form-success" role="status">
          {noticeMsg}
        </p>
      ) : null}

      {activeUsages.length > 0 ? (
        <div className="doc-seal-gallery">
          {activeUsages.map((usage) => {
            const canRevoke = isSealManager || usage.appliedBy === currentProfileId;
            return (
              <div key={usage.id} className="doc-seal-usage-card">
                <div className="doc-seal-stamp-wrap">
                  <SealStampSvg seal={usage.sealSnapshot} size={118} />
                </div>
                <div className="doc-seal-usage-meta">
                  <strong>{usage.sealSnapshot.name}</strong>
                  <div className="item-meta-row">
                    <span className="badge badge-success">已加盖</span>
                    <span className="badge badge-neutral">
                      {sealTypeLabels[usage.sealSnapshot.sealType]}
                    </span>
                    {usage.sealSnapshot.bottomCode ? (
                      <span className="badge badge-neutral tabular-nums">
                        {usage.sealSnapshot.bottomCode}
                      </span>
                    ) : null}
                  </div>
                  <small className="tabular-nums">
                    用印人：{usage.appliedByName} · 用印时间：{usage.appliedAt}
                  </small>
                  {usage.reason ? <small>用印事由：{usage.reason}</small> : null}
                  {canRevoke ? (
                    <div className="form-actions">
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={isPending}
                        onClick={() => handleRevoke(usage.id)}
                      >
                        撤销该印章
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="empty-state">该公文当前尚未加盖电子印章。</p>
      )}

      {canApply && availableSeals.length > 0 ? (
        <form onSubmit={handleApply} className="doc-seal-apply-form">
          <div className="doc-seal-apply-grid">
            <div className="doc-seal-apply-fields">
              <label className="filter-field">
                <span>选择要加盖的部门 / 专用印章</span>
                <select
                  value={selectedSealId}
                  onChange={(e) => setSelectedSealId(e.target.value)}
                >
                  {availableSeals.map((seal) => (
                    <option key={seal.id} value={seal.id}>
                      {seal.name}（{seal.departmentName}）
                    </option>
                  ))}
                </select>
              </label>

              <label className="filter-field">
                <span>用印事由说明（选填）</span>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="例如：审批通过正式用印归档"
                />
              </label>

              <div className="form-actions">
                <button type="submit" className="inline-action-btn" disabled={isPending}>
                  {isPending ? "正在盖章…" : "加盖电子印章"}
                </button>
              </div>
            </div>

            {selectedSeal ? (
              <div className="doc-seal-mini-preview" aria-label="待加盖印章预览">
                <SealStampSvg seal={selectedSeal} size={102} />
                <small>{selectedSeal.name}</small>
              </div>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
