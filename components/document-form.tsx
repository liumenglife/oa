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
}

type DocumentFormProps = {
  error?: string;
};

export function DocumentForm({ error }: DocumentFormProps) {
  return (
    <form className="document-form" action={saveDraftFormAction}>
      {error ? <p className="form-error" role="alert">保存草稿失败：{error}</p> : null}
      <label>
        公文标题
        <input name="title" placeholder="例如：关于办公用品采购的请示" />
      </label>
      <label>
        正文
        <textarea name="body" placeholder="填写背景、事项、依据和期望审批意见" rows={9} />
      </label>
      <label>
        紧急程度
        <select name="urgency" defaultValue="normal">
          {urgencyOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="attachment-placeholder">
        <strong>附件占位</strong>
        <p>首批页面仅展示上传区域，真实 Supabase Storage 上传将在附件任务中接入。</p>
      </div>
      <div className="form-actions">
        <button type="submit">保存草稿</button>
        <a className="text-action" href="/documents/drafts">到草稿箱提交</a>
      </div>
    </form>
  );
}
