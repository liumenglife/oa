import { urgencyLabels, type DocumentUrgency } from "@/lib/documents";

const urgencyOptions = Object.entries(urgencyLabels) as [DocumentUrgency, string][];

export function DocumentForm() {
  return (
    <form className="document-form">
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
        <button type="button">保存草稿</button>
        <button type="button">提交审批</button>
      </div>
    </form>
  );
}
