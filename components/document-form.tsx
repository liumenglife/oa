import Link from "next/link";
import { redirect } from "next/navigation";
import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";
import { saveDocumentDraftAction } from "@/lib/document-actions";

const urgencyOptions = Object.entries(urgencyLabels) as [DocumentUrgency, string][];

async function saveDraftFormAction(formData: FormData) {
  "use server";

  const result = await saveDocumentDraftAction(formData);
  if (!result.ok) {
    redirect(`/documents/new?error=${encodeURIComponent(result.error)}`);
  }
  redirect(`/documents/${result.documentId}?saved=1`);
}

type DocumentFormProps = {
  error?: string;
};

export function DocumentForm({ error }: DocumentFormProps) {
  return (
    <form className="document-form" action={saveDraftFormAction}>
      {error ? (
        <p className="form-error" role="alert">
          保存草稿失败：{error}
        </p>
      ) : null}
      <label>
        <span>公文标题</span>
        <input name="title" placeholder="例如：关于 2026 年第二季度办公耗材采购预算的请示" required />
      </label>
      <label>
        <span>公文正文</span>
        <textarea name="body" placeholder="填写背景、请示事项、依据及期望审批意见" rows={10} required />
      </label>
      <label>
        <span>紧急程度</span>
        <select name="urgency" defaultValue="normal">
          {urgencyOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="attachment-placeholder">
        <strong>附件说明</strong>
        <p>点击「保存草稿并继续」后将自动跳转至公文详情页，可在详情页上传附件并一键提交审批。</p>
      </div>
      <div className="form-actions">
        <button type="submit">保存草稿并继续</button>
        <Link className="text-action" href="/documents/drafts">
          返回草稿箱
        </Link>
      </div>
    </form>
  );
}
