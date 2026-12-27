"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { SealStampSvg } from "@/components/seal-stamp-svg";
import {
  batchGenerateDepartmentSealsAction,
  createOrgSealAction,
  deleteOrgSealAction,
  toggleOrgSealAction,
  updateOrgSealAction,
} from "@/lib/seal-actions";
import {
  buildBatchDepartmentSealDrafts,
  sealTypeLabels,
  type OrgSealItem,
  type SealType,
  type SealUsageItem,
} from "@/lib/seals";

type DeptOption = {
  id: string;
  name: string;
  pathLabel: string;
  parentId: string | null;
  orgType?: "company" | "department";
};

type UserOption = {
  id: string;
  name: string;
  email: string;
  departmentName?: string;
  positionNames?: string[];
};

type AdminSealsManagerProps = {
  seals: OrgSealItem[];
  usages: SealUsageItem[];
  departments: DeptOption[];
  profiles: UserOption[];
};

const SEAL_COLOR_PRESETS = [
  { label: "标准公文红", value: "#d91c1c" },
  { label: "深朱砂红", value: "#b91c1c" },
  { label: "印泥赤红", value: "#c81e1e" },
];

export function AdminSealsManager({
  seals,
  usages,
  departments,
  profiles,
}: AdminSealsManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const rootCompany = useMemo(
    () =>
      departments.find((d) => d.orgType === "company" && !d.parentId) ??
      departments.find((d) => d.orgType === "company") ??
      departments[0],
    [departments],
  );
  const rootName = rootCompany?.name ?? "企业集团";

  const [editingSealId, setEditingSealId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [sealType, setSealType] = useState<SealType>("official");
  const [topText, setTopText] = useState(rootName);
  const [centerText, setCenterText] = useState("");
  const [bottomCode, setBottomCode] = useState(
    `OA-SEAL-${String(seals.length + 1).padStart(4, "0")}`,
  );
  const [color, setColor] = useState("#d91c1c");
  const [sizeMm, setSizeMm] = useState(42);
  const [authorizedProfileIds, setAuthorizedProfileIds] = useState<string[]>([]);

  const batchDrafts = useMemo(
    () => buildBatchDepartmentSealDrafts(departments, seals),
    [departments, seals],
  );
  const [selectedBatchDeptIds, setSelectedBatchDeptIds] = useState<string[]>(() =>
    batchDrafts.map((d) => d.departmentId),
  );

  const [keyword, setKeyword] = useState("");
  const [authUserKeyword, setAuthUserKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [errorMessage, setErrorMessage] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");

  const profileMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p.name])),
    [profiles],
  );

  const filteredAuthProfiles = useMemo(() => {
    const q = authUserKeyword.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) =>
      [p.name, p.departmentName ?? "", ...(p.positionNames ?? []), p.email]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [profiles, authUserKeyword]);

  const filteredSeals = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return seals.filter((seal) => {
      if (statusFilter === "active" && !seal.isActive) return false;
      if (statusFilter === "inactive" && seal.isActive) return false;
      if (!q) return true;
      return [seal.name, seal.departmentName, seal.topText, seal.centerText, seal.bottomCode]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [seals, keyword, statusFilter]);

  function handleDepartmentSelect(nextDeptId: string) {
    setDepartmentId(nextDeptId);
    if (editingSealId) return;
    const dept = departments.find((d) => d.id === nextDeptId);
    if (!dept) return;
    const isCompany = dept.orgType === "company" || dept.id === rootCompany?.id;
    setTopText(isCompany ? dept.name : rootName);
    setCenterText(isCompany ? "" : dept.name);
    setName(isCompany ? `${dept.name}公章` : `${rootName}${dept.name}章`);
  }

  function resetForm() {
    setEditingSealId(null);
    setName("");
    setDepartmentId("");
    setSealType("official");
    setTopText(rootName);
    setCenterText("");
    setBottomCode(`OA-SEAL-${String(seals.length + 1).padStart(4, "0")}`);
    setColor("#d91c1c");
    setSizeMm(42);
    setAuthorizedProfileIds([]);
  }

  function startEditSeal(seal: OrgSealItem) {
    setEditingSealId(seal.id);
    setName(seal.name);
    setDepartmentId(seal.departmentId ?? "");
    setSealType(seal.sealType);
    setTopText(seal.topText);
    setCenterText(seal.centerText);
    setBottomCode(seal.bottomCode);
    setColor(seal.color);
    setSizeMm(seal.sizeMm);
    setAuthorizedProfileIds(seal.authorizedProfileIds);
    setErrorMessage("");
    setNoticeMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleAuthorizedProfile(profileId: string) {
    setAuthorizedProfileIds((prev) =>
      prev.includes(profileId) ? prev.filter((id) => id !== profileId) : [...prev, profileId],
    );
  }

  function toggleBatchDept(deptId: string) {
    setSelectedBatchDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
    );
  }

  function handleSubmitSeal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage("");
    setNoticeMessage("");

    const fd = new FormData();
    if (editingSealId) fd.set("sealId", editingSealId);
    fd.set("name", name.trim());
    fd.set("departmentId", departmentId);
    fd.set("sealType", sealType);
    fd.set("topText", topText.trim());
    fd.set("centerText", centerText.trim());
    fd.set("bottomCode", bottomCode.trim());
    fd.set("color", color);
    fd.set("sizeMm", String(sizeMm));
    for (const pid of authorizedProfileIds) {
      fd.append("authorizedProfileIds", pid);
    }

    startTransition(async () => {
      const res = editingSealId
        ? await updateOrgSealAction(fd)
        : await createOrgSealAction(fd);
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      setNoticeMessage(res.message ?? "印章已保存。");
      resetForm();
      router.refresh();
    });
  }

  function handleBatchGenerate() {
    setErrorMessage("");
    setNoticeMessage("");
    const activeIds = selectedBatchDeptIds.filter((id) =>
      batchDrafts.some((d) => d.departmentId === id),
    );
    const fd = new FormData();
    for (const id of activeIds) {
      fd.append("departmentIds", id);
    }
    fd.set("color", color);

    startTransition(async () => {
      const res = await batchGenerateDepartmentSealsAction(fd);
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      setNoticeMessage(res.message ?? "部门印章已批量生成。");
      router.refresh();
    });
  }

  function handleToggleSeal(seal: OrgSealItem) {
    setErrorMessage("");
    setNoticeMessage("");
    const fd = new FormData();
    fd.set("sealId", seal.id);
    fd.set("nextActive", seal.isActive ? "false" : "true");

    startTransition(async () => {
      const res = await toggleOrgSealAction(fd);
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      setNoticeMessage(res.message ?? "印章状态已更新。");
      router.refresh();
    });
  }

  function handleDeleteSeal(seal: OrgSealItem) {
    setErrorMessage("");
    setNoticeMessage("");
    const fd = new FormData();
    fd.set("sealId", seal.id);

    startTransition(async () => {
      const res = await deleteOrgSealAction(fd);
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      setNoticeMessage(res.message ?? "印章已删除。");
      router.refresh();
    });
  }

  return (
    <div className="seal-manager-stack">
      {errorMessage ? (
        <p className="form-error" role="alert">
          操作失败：{errorMessage}
        </p>
      ) : null}
      {noticeMessage ? (
        <p className="form-success" role="status">
          {noticeMessage}
        </p>
      ) : null}

      {/* 一、按组织架构一键批量生成部门印章 */}
      <section className="list-panel" aria-labelledby="batch-seal-title">
        <div className="filter-panel-head">
          <div>
            <h2 id="batch-seal-title">按组织架构一键生成部门印章</h2>
            <small className="filter-summary-note">
              自动读取当前企业组织树，为尚未建章的机构与部门快速生成标准圆形公章（环排集团名称 + 中部部门名称 + 防伪编码）。
            </small>
          </div>
          {batchDrafts.length > 0 ? (
            <button
              type="button"
              className="inline-action-btn"
              disabled={isPending}
              onClick={handleBatchGenerate}
            >
              {isPending
                ? "生成中…"
                : `一键生成选中部门印章（${
                    selectedBatchDeptIds.filter((id) =>
                      batchDrafts.some((d) => d.departmentId === id),
                    ).length || batchDrafts.length
                  } 枚）`}
            </button>
          ) : null}
        </div>

        {batchDrafts.length === 0 ? (
          <p className="empty-state">当前组织树中的全部机构与部门均已生成专属印章。</p>
        ) : (
          <div className="seal-batch-grid">
            {batchDrafts.map((draft) => {
              const checked = selectedBatchDeptIds.includes(draft.departmentId);
              return (
                <label
                  key={draft.departmentId}
                  className={checked ? "seal-batch-card is-selected" : "seal-batch-card"}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleBatchDept(draft.departmentId)}
                  />
                  <div className="seal-batch-preview">
                    <SealStampSvg
                      seal={{
                        name: draft.name,
                        sealType: draft.sealType,
                        topText: draft.topText,
                        centerText: draft.centerText,
                        bottomCode: draft.bottomCode,
                        color,
                      }}
                      size={74}
                    />
                  </div>
                  <div className="seal-batch-meta">
                    <strong>{draft.name}</strong>
                    <small>部门：{draft.departmentName}</small>
                    <small className="tabular-nums">编号：{draft.bottomCode}</small>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </section>

      {/* 二、印章设计器与实时矢量预览（新建 / 编辑） */}
      <section className="list-panel" aria-labelledby="seal-designer-title">
        <div className="filter-panel-head">
          <div>
            <h2 id="seal-designer-title">
              {editingSealId ? "编辑电子印章配置" : "自定义生成印章"}
            </h2>
            <small className="filter-summary-note">
              支持机构/部门公章、业务专用章（合同/财务/人事章）与个人审核方章，右侧实时预览矢量套红效果。
            </small>
          </div>
          {editingSealId ? (
            <button type="button" className="secondary-btn" onClick={resetForm}>
              取消编辑
            </button>
          ) : null}
        </div>

        <div className="seal-designer-grid">
          <form onSubmit={handleSubmitSeal} className="seal-designer-form">
            <div className="seal-form-row">
              <label className="filter-field">
                <span>所属机构 / 部门（选填）</span>
                <select
                  value={departmentId}
                  onChange={(e) => handleDepartmentSelect(e.target.value)}
                >
                  <option value="">全集团通用 / 不绑定单一部门</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.pathLabel}
                    </option>
                  ))}
                </select>
              </label>

              <label className="filter-field">
                <span>印章类型</span>
                <select
                  value={sealType}
                  onChange={(e) => setSealType(e.target.value as SealType)}
                >
                  <option value="official">{sealTypeLabels.official}</option>
                  <option value="dedicated">{sealTypeLabels.dedicated}</option>
                  <option value="personal">{sealTypeLabels.personal}</option>
                </select>
              </label>
            </div>

            <div className="seal-form-row">
              <label className="filter-field">
                <span>印章台账名称 *</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：三一集团综合管理部公章 / 合同专用章"
                  required
                />
              </label>

              <label className="filter-field">
                <span>印章防伪编码（底部微字，选填）</span>
                <input
                  type="text"
                  value={bottomCode}
                  onChange={(e) => setBottomCode(e.target.value)}
                  placeholder="例如：OA-SEAL-0001"
                />
              </label>
            </div>

            <div className="seal-form-row">
              <label className="filter-field">
                <span>
                  {sealType === "personal" ? "方章文字（2~4 字）*" : "上弧环排主体名称 *"}
                </span>
                <input
                  type="text"
                  value={topText}
                  onChange={(e) => setTopText(e.target.value)}
                  placeholder="例如：三一集团"
                  required
                />
              </label>

              <label className="filter-field">
                <span>
                  {sealType === "personal"
                    ? "自定义方章落款（留空同左）"
                    : "中下部横排部门 / 专用章副标题"}
                </span>
                <input
                  type="text"
                  value={centerText}
                  onChange={(e) => setCenterText(e.target.value)}
                  placeholder={
                    sealType === "dedicated" ? "例如：合同专用章" : "例如：综合管理部（集团总章可留空）"
                  }
                />
              </label>
            </div>

            <div className="seal-form-row">
              <label className="filter-field">
                <span>印泥色号</span>
                <div className="seal-color-strip">
                  {SEAL_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      className={
                        color === preset.value ? "seal-color-chip is-active" : "seal-color-chip"
                      }
                      onClick={() => setColor(preset.value)}
                    >
                      <span
                        className="seal-color-dot"
                        style={{ backgroundColor: preset.value }}
                        aria-hidden="true"
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </label>

              <label className="filter-field">
                <span>
                  印章标准直径（<span className="tabular-nums">{sizeMm} mm</span>）
                </span>
                <input
                  type="range"
                  min={28}
                  max={52}
                  value={sizeMm}
                  onChange={(e) => setSizeMm(Number(e.target.value))}
                />
              </label>
            </div>

            <fieldset className="seal-auth-fieldset">
              <legend>指定授权用印人（按具体组织成员授权，已选 {authorizedProfileIds.length} 人）</legend>
              <div className="seal-auth-toolbar">
                <span className="seal-auth-hint">
                  留空则仅系统管理员及拥有「加盖印章」权限者可用；如需维护企业人员，请前往
                  <Link href="/admin/users" className="seal-auth-link">用户管理</Link>。
                </span>
                <input
                  type="search"
                  className="seal-auth-search"
                  value={authUserKeyword}
                  onChange={(e) => setAuthUserKeyword(e.target.value)}
                  placeholder="按姓名、部门或岗位筛选成员"
                  aria-label="筛选授权用印人"
                />
              </div>
              <div className="seal-auth-user-grid">
                {filteredAuthProfiles.map((p) => {
                  const meta = [p.departmentName, ...(p.positionNames ?? [])].filter(Boolean).join(" · ");
                  return (
                    <label
                      key={p.id}
                      className={authorizedProfileIds.includes(p.id) ? "seal-auth-user-card is-checked" : "seal-auth-user-card"}
                    >
                      <input
                        type="checkbox"
                        checked={authorizedProfileIds.includes(p.id)}
                        onChange={() => toggleAuthorizedProfile(p.id)}
                      />
                      <span className="seal-auth-user-info">
                        <strong>{p.name}</strong>
                        <small>{meta || "未分配组织"}</small>
                      </span>
                    </label>
                  );
                })}
                {filteredAuthProfiles.length === 0 ? (
                  <p className="empty-state">未匹配到符合条件的组织成员。</p>
                ) : null}
              </div>
            </fieldset>

            <div className="form-actions">
              <button type="submit" className="inline-action-btn" disabled={isPending}>
                {isPending
                  ? "保存中…"
                  : editingSealId
                    ? "保存印章修订"
                    : "生成并启用该印章"}
              </button>
            </div>
          </form>

          {/* 右侧实时矢量预览画布 */}
          <div className="seal-live-preview-stage" aria-label="电子印章实时预览">
            <span className="seal-preview-caption">实时矢量预览（1:1 套红效果）</span>
            <div className="seal-preview-paper">
              <SealStampSvg
                seal={{
                  name: name || topText || "预览印章",
                  sealType,
                  topText: topText || rootName,
                  centerText,
                  bottomCode,
                  color,
                }}
                size={168}
              />
            </div>
            <small className="seal-preview-meta tabular-nums">
              {sealTypeLabels[sealType]} · 直径 {sizeMm} mm · SVG 矢量打印无锯齿
            </small>
          </div>
        </div>
      </section>

      {/* 三、已生成印章库与授权管理 */}
      <section className="list-panel" aria-labelledby="seal-library-title">
        <div className="filter-panel-head">
          <h2 id="seal-library-title">
            印章库台账（
            <span className="tabular-nums">
              {filteredSeals.length}/{seals.length}
            </span>
            ）
          </h2>
          <div className="seal-library-filters">
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索印章名称、部门或编号"
            />
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | "active" | "inactive")
              }
            >
              <option value="all">全部状态</option>
              <option value="active">启用中</option>
              <option value="inactive">已停用</option>
            </select>
          </div>
        </div>

        {filteredSeals.length === 0 ? (
          <p className="empty-state">暂无匹配的电子印章，可使用上方一键生成或自定义新建。</p>
        ) : (
          <div className="seal-library-grid">
            {filteredSeals.map((seal) => (
              <article
                key={seal.id}
                className={seal.isActive ? "seal-card" : "seal-card is-disabled"}
              >
                <div className="seal-card-stamp">
                  <SealStampSvg seal={seal} size={116} />
                </div>
                <div className="seal-card-body">
                  <div className="item-meta-row">
                    <strong>{seal.name}</strong>
                    <span className={seal.isActive ? "badge badge-success" : "badge badge-neutral"}>
                      {seal.isActive ? "启用中" : "已停用"}
                    </span>
                  </div>
                  <div className="item-meta-row">
                    <span className="badge badge-neutral">{sealTypeLabels[seal.sealType]}</span>
                    <span className="badge badge-accent">{seal.departmentName}</span>
                    {seal.bottomCode ? (
                      <span className="badge badge-neutral tabular-nums">{seal.bottomCode}</span>
                    ) : null}
                  </div>
                  <small className="tabular-nums">
                    已用印：{seal.usageCount} 次 · 授权：
                    {seal.authorizedProfileIds.length > 0
                      ? seal.authorizedProfileIds
                          .map((id) => profileMap.get(id) ?? "成员")
                          .join("、")
                      : "管理员及持有「加盖印章」权限者"}
                  </small>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => startEditSeal(seal)}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={isPending}
                      onClick={() => handleToggleSeal(seal)}
                    >
                      {seal.isActive ? "停用" : "启用"}
                    </button>
                    {seal.usageCount === 0 ? (
                      <button
                        type="button"
                        className="secondary-btn danger-btn"
                        disabled={isPending}
                        onClick={() => handleDeleteSeal(seal)}
                      >
                        删除
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 四、近期用印台账记录 */}
      <section className="list-panel" aria-labelledby="seal-usage-log-title">
        <h2 id="seal-usage-log-title">
          近期用印台账（<span className="tabular-nums">{usages.length}</span>）
        </h2>
        {usages.length === 0 ? (
          <p className="empty-state">暂无用印记录。可在已审批公文详情页或门户信息发布页加盖印章。</p>
        ) : (
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>用印时间</th>
                  <th>所盖印章</th>
                  <th>关联公文 / 发文</th>
                  <th>用印人</th>
                  <th>用印事由</th>
                  <th className="audit-col-action">状态</th>
                </tr>
              </thead>
              <tbody>
                {usages.map((usage) => (
                  <tr key={usage.id}>
                    <td className="tabular-nums audit-time-cell">{usage.appliedAt}</td>
                    <td>
                      <strong>{usage.sealSnapshot.name}</strong>
                      {usage.sealSnapshot.bottomCode ? (
                        <div className="audit-code-tag">{usage.sealSnapshot.bottomCode}</div>
                      ) : null}
                    </td>
                    <td>
                      {usage.articleId ? (
                        <Link className="item-title-link" href={`/portal/${usage.articleId}`}>
                          {usage.articleTitle || "门户正式发文"}
                        </Link>
                      ) : usage.documentId ? (
                        <Link className="item-title-link" href={`/documents/${usage.documentId}`}>
                          {usage.documentTitle || "内部公文"}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{usage.appliedByName}</td>
                    <td>{usage.reason || "—"}</td>
                    <td className="audit-col-action">
                      <span
                        className={
                          usage.status === "applied"
                            ? "badge badge-success"
                            : "badge badge-neutral"
                        }
                      >
                        {usage.status === "applied" ? "已生效" : "已撤销"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
