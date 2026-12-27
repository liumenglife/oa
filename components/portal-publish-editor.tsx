"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { WordRichEditor } from "@/components/word-rich-editor";
import {
  publishCategoryLabels,
  publishScopeLabels,
  type PublishCategory,
  type PublishScopeType,
} from "@/lib/bpm/free-flow";
import type { PublishedArticleDetail } from "@/lib/portal";
import {
  quickPublishArticleAction,
  updateAndRepublishArticleAction,
} from "@/lib/portal-actions";
import { isRichTextEmpty } from "@/lib/rich-text";
import type { OrgSealItem } from "@/lib/seals";

type OrgScopeOption = {
  id: string;
  pathLabel: string;
};

type RedHeaderDefaults = {
  headerOrgName: string;
  signOrgName: string;
  issueDate: string;
  printOrgName: string;
};

type PortalPublishEditorProps = {
  orgOptions: OrgScopeOption[];
  redHeaderDefaults: RedHeaderDefaults;
  availableSeals?: OrgSealItem[];
  editingArticle?: PublishedArticleDetail | null;
};

const categories: PublishCategory[] = ["red_header", "notice", "news", "policy"];

export function PortalPublishEditor({
  orgOptions,
  redHeaderDefaults,
  availableSeals = [],
  editingArticle = null,
}: PortalPublishEditorProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState(editingArticle?.title ?? "");
  const [category, setCategory] = useState<PublishCategory>(
    editingArticle?.category ?? "red_header",
  );
  const [docNumber, setDocNumber] = useState(editingArticle?.docNumber ?? "");
  const [scopeType, setScopeType] = useState<PublishScopeType>(
    editingArticle?.scopeType ?? "all",
  );
  const [scopeDepartmentIds, setScopeDepartmentIds] = useState<string[]>(
    editingArticle?.scopeDepartmentIds ?? [],
  );
  const [isPinned, setIsPinned] = useState<boolean>(editingArticle?.isPinned ?? false);
  const [coverImageUrl, setCoverImageUrl] = useState(editingArticle?.coverImageUrl ?? "");
  const [summary, setSummary] = useState(editingArticle?.summary ?? "");
  const [headerOrgName, setHeaderOrgName] = useState(
    editingArticle?.headerOrgName || redHeaderDefaults.headerOrgName,
  );
  const [recipientOrg, setRecipientOrg] = useState(editingArticle?.recipientOrg ?? "");
  const [signOrgName, setSignOrgName] = useState(
    editingArticle?.signOrgName || redHeaderDefaults.signOrgName,
  );
  const [issueDate, setIssueDate] = useState(
    editingArticle?.issueDate || redHeaderDefaults.issueDate,
  );
  const [printOrgName, setPrintOrgName] = useState(
    editingArticle?.printOrgName || redHeaderDefaults.printOrgName,
  );
  const [selectedSealId, setSelectedSealId] = useState(editingArticle?.sealId ?? "");
  const [bodyHtml, setBodyHtml] = useState(editingArticle?.body ?? "");

  const selectedSealSnapshot =
    availableSeals.find((s) => s.id === selectedSealId) ??
    (selectedSealId && editingArticle?.sealId === selectedSealId
      ? editingArticle.sealSnapshot
      : null);

  const [errorMessage, setErrorMessage] = useState("");
  const [successInfo, setSuccessInfo] = useState<{ articleId: string; message: string } | null>(
    null,
  );

  const toggleDept = (id: string) => {
    setScopeDepartmentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessInfo(null);

    if (!title.trim()) {
      setErrorMessage("发布标题不能为空（你填写的正文与其他要素已保留，请补填标题后再次提交）");
      return;
    }
    if (!bodyHtml.trim() || isRichTextEmpty(bodyHtml)) {
      setErrorMessage("正式正文不能为空（请填写正文内容后再发布）");
      return;
    }
    if (scopeType === "departments" && scopeDepartmentIds.length === 0) {
      setErrorMessage("按指定机构/部门发布时，请至少勾选一个可见组织（已填内容均已保留）");
      return;
    }

    const formData = new FormData();
    if (editingArticle) {
      formData.set("articleId", editingArticle.id);
      formData.set("shouldRepublish", "true");
    }
    formData.set("title", title.trim());
    formData.set("body", bodyHtml);
    formData.set("category", category);
    formData.set("docNumber", docNumber.trim());
    formData.set("scopeType", scopeType);
    if (scopeType === "departments") {
      for (const id of scopeDepartmentIds) {
        formData.append("scopeDepartmentIds", id);
      }
    }
    formData.set("isPinned", isPinned ? "true" : "false");
    formData.set("coverImageUrl", coverImageUrl.trim());
    formData.set("summary", summary.trim());
    formData.set("headerOrgName", headerOrgName.trim());
    formData.set("recipientOrg", recipientOrg.trim());
    formData.set("signOrgName", signOrgName.trim());
    formData.set("issueDate", issueDate.trim());
    formData.set("printOrgName", printOrgName.trim());
    formData.set("sealId", selectedSealId);

    startTransition(async () => {
      const result = editingArticle
        ? await updateAndRepublishArticleAction(formData)
        : await quickPublishArticleAction(formData);

      if (!result.ok) {
        // 关键：发布失败绝不跳转刷新，所有已填写的红头要素与 Word 正文完整保留
        setErrorMessage(result.error);
        return;
      }

      setSuccessInfo({
        articleId: result.articleId,
        message: editingArticle
          ? "修订内容已保存并重新发布至企业门户首页。"
          : "公文已成功发布至企业门户首页。",
      });
      router.refresh();
    });
  };

  return (
    <section className="list-panel" aria-labelledby="quick-publish-title">
      <div className="cc-panel-header">
        <div>
          <h2 id="quick-publish-title">
            {editingArticle ? "编辑并重新发布门户公文" : "快速发布到首页"}
          </h2>
          <small>
            {category === "red_header"
              ? "已开启红头文件所见即所得纸面编辑：下方红头纸所见即最终发布与打印效果；支持纸面直接修改且发布失败绝不清空已填内容。"
              : "支持类 Word 所见即所得排版，发布失败时自动保留全部已填写内容。"}
          </small>
        </div>
        {editingArticle ? (
          <Link className="text-action" href="/admin/publish">
            退出编辑，新建发布
          </Link>
        ) : null}
      </div>

      {editingArticle ? (
        <div className="portal-editing-banner" role="status">
          <span>
            正在修订《{editingArticle.title}》（原状态：
            {editingArticle.status === "published" ? "展示中" : "已下架"}
            ）。原文与套红要素已完整载入，修改完成后一键保存并重新发布。
          </span>
          <Link className="text-action" href={`/portal/${editingArticle.id}`}>
            查看当前阅读页
          </Link>
        </div>
      ) : null}

      {errorMessage ? (
        <p className="form-error" role="alert">
          发布失败：{errorMessage}
        </p>
      ) : null}

      {successInfo ? (
        <div className="published-banner" role="status">
          <div>
            <strong>{successInfo.message}</strong>
            <span>你可以立即打开正式发文页核验效果，或继续留在本页微调发布。</span>
          </div>
          <div className="published-banner-actions">
            <Link className="inline-action-btn" href={`/portal/${successInfo.articleId}`}>
              查看正式发文页
            </Link>
            <Link className="secondary-btn" href="/home">
              返回门户首页
            </Link>
          </div>
        </div>
      ) : null}

      <form className="document-form bpm-inline-form" onSubmit={handleSubmit} noValidate>
        <label>
          <span>发布标题</span>
          <input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：关于 2027 年元旦节放假的通知"
          />
        </label>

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
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="例如：集团发〔2026〕103号"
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
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                placeholder="留空则展示极简红头文字头条卡"
              />
            </label>

            <label className="composer-field-full">
              <span>加盖电子印章（选填；选择后将在红头文件落款实时呈现「骑年盖月」印章）</span>
              <select
                name="sealId"
                value={selectedSealId}
                onChange={(e) => setSelectedSealId(e.target.value)}
              >
                <option value="">不加盖印章</option>
                {availableSeals.map((seal) => (
                  <option key={seal.id} value={seal.id}>
                    {seal.name}（{seal.departmentName}）
                  </option>
                ))}
              </select>
            </label>
          </div>

          {category === "red_header" ? (
            <div className="red-header-fields-box">
              <div className="red-header-fields-head">
                <strong>红头文件标准套红要素（GB/T 9704，与下方红头纸面实时双向同步）</strong>
                <small>
                  在此处或直接在下方红头纸面点击均可修改，修改即时呈现在 A4 红头文件画布上
                </small>
              </div>
              <div className="composer-field-grid">
                <label>
                  <span>红头文头机关（如：三一集团）</span>
                  <input
                    name="headerOrgName"
                    value={headerOrgName}
                    onChange={(e) => setHeaderOrgName(e.target.value)}
                    placeholder="默认读取组织树顶层公司名"
                  />
                </label>
                <label>
                  <span>主送机关（选填）</span>
                  <input
                    name="recipientOrg"
                    value={recipientOrg}
                    onChange={(e) => setRecipientOrg(e.target.value)}
                    placeholder="例如：各事业部、各部门"
                  />
                </label>
                <label>
                  <span>落款发文机关署名</span>
                  <input
                    name="signOrgName"
                    value={signOrgName}
                    onChange={(e) => setSignOrgName(e.target.value)}
                    placeholder="例如：三一集团综合管理部"
                  />
                </label>
                <label>
                  <span>成文日期（阿拉伯数字格式）</span>
                  <input
                    name="issueDate"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    placeholder="例如：2026年12月27日"
                  />
                </label>
                <label className="composer-field-full">
                  <span>版记印发机关（页脚左侧）</span>
                  <input
                    name="printOrgName"
                    value={printOrgName}
                    onChange={(e) => setPrintOrgName(e.target.value)}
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
                      checked={scopeDepartmentIds.includes(org.id)}
                      onChange={() => toggleDept(org.id)}
                    />
                    <span>{org.pathLabel}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
            />
            <span>设为首页置顶 / 头条推荐</span>
          </label>
        </div>

        <label>
          <span>摘要（选填，留空自动提取正文前 140 字）</span>
          <input
            name="summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="用于首页头条卡片展示的简短摘要"
          />
        </label>

        <div className="editor-field-block">
          <span className="editor-field-label">
            {category === "red_header"
              ? "红头文件所见即所得排版编辑区（A4 纸面与发布效果 1:1 一致）"
              : "正式正文（Word 所见即所得）"}
          </span>
          <WordRichEditor
            key={editingArticle?.id ?? "quick-publish-new"}
            name="body"
            defaultValue={editingArticle?.body ?? ""}
            onChangeHtml={setBodyHtml}
            label="正式正文"
            placeholder="在此直接输入正式公文正文，默认三号仿宋、自然段首行缩进两字，支持加粗、公文红字与表格排版"
            redHeaderLayout={
              category === "red_header"
                ? {
                    headerOrgName,
                    docNumber,
                    title,
                    recipientOrg,
                    signOrgName,
                    issueDate,
                    printOrgName,
                    sealSnapshot: selectedSealSnapshot,
                    onHeaderOrgNameChange: setHeaderOrgName,
                    onDocNumberChange: setDocNumber,
                    onTitleChange: setTitle,
                    onRecipientOrgChange: setRecipientOrg,
                    onSignOrgNameChange: setSignOrgName,
                    onIssueDateChange: setIssueDate,
                    onPrintOrgNameChange: setPrintOrgName,
                  }
                : null
            }
          />
        </div>

        {errorMessage ? (
          <p className="form-error" role="alert">
            发布失败：{errorMessage}
          </p>
        ) : null}

        <div className="form-actions">
          <button type="submit" disabled={isPending}>
            {isPending
              ? "正在提交发布…"
              : editingArticle
                ? "保存修改并重新发布到门户首页"
                : "立即发布到门户首页"}
          </button>
          {editingArticle ? (
            <Link className="text-action" href="/admin/publish">
              取消编辑
            </Link>
          ) : null}
        </div>
      </form>
    </section>
  );
}
