"use client";

import { useState } from "react";
import {
  publishCategoryLabels,
  publishScopeLabels,
  type PublishCategory,
  type PublishScopeType,
} from "@/lib/bpm/free-flow";

export type OrgScopeOption = {
  id: string;
  pathLabel: string;
};

type PublishScopeFieldsProps = {
  defaultCategory?: PublishCategory;
  defaultScopeType?: PublishScopeType;
  defaultScopeDepartmentIds?: string[];
  defaultDocNumber?: string;
  defaultIsPinned?: boolean;
  defaultCoverImageUrl?: string;
  orgOptions: OrgScopeOption[];
};

const categories: PublishCategory[] = ["red_header", "notice", "news", "policy"];

export function PublishScopeFields({
  defaultCategory = "notice",
  defaultScopeType = "all",
  defaultScopeDepartmentIds = [],
  defaultDocNumber = "",
  defaultIsPinned = false,
  defaultCoverImageUrl = "",
  orgOptions,
}: PublishScopeFieldsProps) {
  const [scopeType, setScopeType] = useState<PublishScopeType>(defaultScopeType);
  const [selectedIds, setSelectedIds] = useState<string[]>(defaultScopeDepartmentIds);

  const toggleDept = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <div className="publish-fields-box">
      <div className="composer-field-grid">
        <label>
          <span>发布栏目</span>
          <select name="category" defaultValue={defaultCategory}>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {publishCategoryLabels[cat]}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>正式文号（选填，红头文件推荐填写）</span>
          <input
            name="docNumber"
            defaultValue={defaultDocNumber}
            placeholder="例如：三一发〔2026〕001号"
          />
        </label>

        <label>
          <span>发布可见范围</span>
          <select
            name="scopeType"
            value={scopeType}
            onChange={(e) => setScopeType(e.target.value as PublishScopeType)}
          >
            {(Object.keys(publishScopeLabels) as PublishScopeType[]).map((s) => (
              <option key={s} value={s}>
                {publishScopeLabels[s]}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>头条封面图链接（选填）</span>
          <input
            name="coverImageUrl"
            defaultValue={defaultCoverImageUrl}
            placeholder="留空则展示极简红头文字头条卡"
          />
        </label>
      </div>

      {scopeType === "departments" ? (
        <div className="cc-org-groups">
          <span className="cc-org-group-label">
            勾选可见机构 / 部门（选中上级公司或总部，其全部下属部门员工均可阅读）
          </span>
          <div className="checkbox-group">
            {orgOptions.map((org) => (
              <label key={org.id}>
                <input
                  type="checkbox"
                  name="scopeDepartmentIds"
                  value={org.id}
                  checked={selectedIds.includes(org.id)}
                  onChange={() => toggleDept(org.id)}
                />
                <span>{org.pathLabel}</span>
              </label>
            ))}
          </div>
        </div>
      ) : null}

      <label className="checkbox-inline">
        <input type="checkbox" name="isPinned" defaultChecked={defaultIsPinned} />
        <span>设为首页置顶 / 头条推荐</span>
      </label>
    </div>
  );
}
