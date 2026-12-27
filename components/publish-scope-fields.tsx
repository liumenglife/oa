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
  defaultHeaderOrgName?: string;
  defaultRecipientOrg?: string;
  defaultSignOrgName?: string;
  defaultIssueDate?: string;
  defaultPrintOrgName?: string;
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
  defaultHeaderOrgName = "",
  defaultRecipientOrg = "",
  defaultSignOrgName = "",
  defaultIssueDate = "",
  defaultPrintOrgName = "",
  orgOptions,
}: PublishScopeFieldsProps) {
  const [category, setCategory] = useState<PublishCategory>(defaultCategory);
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
          <select
            name="category"
            value={category}
            onChange={(e) => setCategory(e.target.value as PublishCategory)}
          >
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
            placeholder="例如：三一发〔2026〕103号"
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

      {category === "red_header" ? (
        <div className="red-header-fields-box">
          <div className="red-header-fields-head">
            <strong>红头文件标准套红要素（GB/T 9704）</strong>
            <small>选择「红头文件」栏目将按标准 A4 套红双线、三号仿宋、右空四字落款与版记格式发布</small>
          </div>
          <div className="composer-field-grid">
            <label>
              <span>红头文头机关（如：三一集团）</span>
              <input
                name="headerOrgName"
                defaultValue={defaultHeaderOrgName}
                placeholder="默认读取组织树顶层公司名"
              />
            </label>
            <label>
              <span>主送机关（选填）</span>
              <input
                name="recipientOrg"
                defaultValue={defaultRecipientOrg}
                placeholder="例如：各事业部、各部门"
              />
            </label>
            <label>
              <span>落款发文机关署名</span>
              <input
                name="signOrgName"
                defaultValue={defaultSignOrgName}
                placeholder="例如：三一集团综合管理部"
              />
            </label>
            <label>
              <span>成文日期（阿拉伯数字格式）</span>
              <input
                name="issueDate"
                defaultValue={defaultIssueDate}
                placeholder="例如：2026年12月27日"
              />
            </label>
            <label className="composer-field-full">
              <span>版记印发机关（页脚左侧）</span>
              <input
                name="printOrgName"
                defaultValue={defaultPrintOrgName}
                placeholder="例如：三一集团综合管理部办公室"
              />
            </label>
          </div>
        </div>
      ) : null}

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
