"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import {
  createExternalApiClientAction,
  deleteExternalApiClientAction,
  retryExternalWebhookAction,
  rotateExternalApiKeyAction,
  testExternalWebhookAction,
  updateExternalApiClientAction,
} from "@/lib/integrations/admin-actions";
import {
  webhookDeliveryStatusLabels,
  webhookEventLabels,
  type ExternalApiClientRecord,
  type ExternalWebhookDeliveryRecord,
} from "@/lib/integrations/types";

type TemplateOption = {
  key: string;
  name: string;
};

type AdminIntegrationsManagerProps = {
  clients: ExternalApiClientRecord[];
  deliveries: ExternalWebhookDeliveryRecord[];
  templates: TemplateOption[];
};

type RevealedSecretState = {
  title: string;
  apiKey: string;
  webhookSecret?: string;
};

export function AdminIntegrationsManager({
  clients,
  deliveries,
  templates,
}: AdminIntegrationsManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [newName, setNewName] = useState("");
  const [newClientKey, setNewClientKey] = useState("");
  const [newWebhookUrl, setNewWebhookUrl] = useState("");
  const [newAllowedTemplates, setNewAllowedTemplates] = useState<string[]>([]);

  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<RevealedSecretState | null>(null);
  const [copiedField, setCopiedField] = useState("");

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(""), 2000);
    } catch {
      setCopiedField("");
    }
  };

  const toggleNewTemplate = (key: string) => {
    setNewAllowedTemplates((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    if (!newName.trim()) {
      setFeedback({ kind: "err", text: "请填写外部接入系统名称" });
      return;
    }

    const formData = new FormData();
    formData.set("name", newName.trim());
    formData.set("clientKey", newClientKey.trim());
    formData.set("webhookUrl", newWebhookUrl.trim());
    for (const key of newAllowedTemplates) {
      formData.append("allowedTemplates", key);
    }

    startTransition(async () => {
      const res = await createExternalApiClientAction(formData);
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.error });
        return;
      }
      setRevealedSecret({
        title: `外部应用「${res.name}」（${res.clientKey}）已创建，请立即保存下方明文 API Key（关闭后不再显示）`,
        apiKey: res.rawApiKey,
        webhookSecret: res.webhookSecret,
      });
      setFeedback({ kind: "ok", text: `已创建外部应用「${res.name}」` });
      setNewName("");
      setNewClientKey("");
      setNewWebhookUrl("");
      setNewAllowedTemplates([]);
      router.refresh();
    });
  };

  const handleRotate = (client: ExternalApiClientRecord, rotateSecret: boolean) => {
    setFeedback(null);
    const formData = new FormData();
    formData.set("clientId", client.id);
    formData.set("rotateSecret", rotateSecret ? "true" : "false");

    startTransition(async () => {
      const res = await rotateExternalApiKeyAction(formData);
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.error });
        return;
      }
      setRevealedSecret({
        title: `应用「${client.name}」密钥已轮换（旧 API Key 已立即失效），请妥善保存新密钥`,
        apiKey: res.rawApiKey,
        webhookSecret: res.webhookSecret,
      });
      setFeedback({ kind: "ok", text: `已为「${client.name}」生成新 API Key` });
      router.refresh();
    });
  };

  const handleToggleActive = (client: ExternalApiClientRecord) => {
    setFeedback(null);
    const formData = new FormData();
    formData.set("clientId", client.id);
    formData.set("name", client.name);
    formData.set("webhookUrl", client.webhookUrl);
    formData.set("isActive", client.isActive ? "false" : "true");
    for (const key of client.allowedTemplates) {
      formData.append("allowedTemplates", key);
    }

    startTransition(async () => {
      const res = await updateExternalApiClientAction(formData);
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.error });
        return;
      }
      setFeedback({
        kind: "ok",
        text: client.isActive ? `已停用「${client.name}」` : `已重新启用「${client.name}」`,
      });
      router.refresh();
    });
  };

  const handleSaveClient = (e: FormEvent<HTMLFormElement>, clientId: string) => {
    e.preventDefault();
    setFeedback(null);
    const formData = new FormData(e.currentTarget);
    formData.set("clientId", clientId);

    startTransition(async () => {
      const res = await updateExternalApiClientAction(formData);
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.error });
        return;
      }
      setFeedback({ kind: "ok", text: res.message ?? "应用配置已保存" });
      router.refresh();
    });
  };

  const handleDelete = (client: ExternalApiClientRecord) => {
    setFeedback(null);
    const formData = new FormData();
    formData.set("clientId", client.id);

    startTransition(async () => {
      const res = await deleteExternalApiClientAction(formData);
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.error });
        return;
      }
      setFeedback({ kind: "ok", text: `已删除外部应用「${client.name}」` });
      router.refresh();
    });
  };

  const handleTestWebhook = (client: ExternalApiClientRecord) => {
    setFeedback(null);
    const formData = new FormData();
    formData.set("clientId", client.id);

    startTransition(async () => {
      const res = await testExternalWebhookAction(formData);
      if (!res.ok) {
        setFeedback({ kind: "err", text: `测试回调失败：${res.error}` });
        router.refresh();
        return;
      }
      setFeedback({ kind: "ok", text: res.message ?? "测试回调已送达" });
      router.refresh();
    });
  };

  const handleRetryDelivery = (deliveryId: string) => {
    setFeedback(null);
    const formData = new FormData();
    formData.set("deliveryId", deliveryId);

    startTransition(async () => {
      const res = await retryExternalWebhookAction(formData);
      if (!res.ok) {
        setFeedback({ kind: "err", text: `重推失败：${res.error}` });
        router.refresh();
        return;
      }
      setFeedback({ kind: "ok", text: res.message ?? "回调重推成功" });
      router.refresh();
    });
  };

  return (
    <div className="integration-stack">
      {feedback ? (
        <p
          className={feedback.kind === "ok" ? "form-success" : "form-error"}
          role={feedback.kind === "ok" ? "status" : "alert"}
        >
          {feedback.text}
        </p>
      ) : null}

      {revealedSecret ? (
        <section className="integration-secret-banner" aria-label="一次性明文密钥展示">
          <div className="integration-secret-head">
            <strong>{revealedSecret.title}</strong>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setRevealedSecret(null)}
            >
              我已保存，关闭提示
            </button>
          </div>
          <div className="integration-secret-row">
            <span>API Key（仅显示一次）：</span>
            <code>{revealedSecret.apiKey}</code>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => copyText("apiKey", revealedSecret.apiKey)}
            >
              {copiedField === "apiKey" ? "已复制" : "复制 API Key"}
            </button>
          </div>
          {revealedSecret.webhookSecret ? (
            <div className="integration-secret-row">
              <span>Webhook 签名密钥：</span>
              <code>{revealedSecret.webhookSecret}</code>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => copyText("webhookSecret", revealedSecret.webhookSecret!)}
              >
                {copiedField === "webhookSecret" ? "已复制" : "复制签名密钥"}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 1. 新建外部系统应用 */}
      <section className="list-panel" aria-labelledby="create-ext-client-title">
        <h2 id="create-ext-client-title">接入新的外部业务系统</h2>
        <form className="document-form bpm-inline-form" onSubmit={handleCreate}>
          <div className="composer-field-grid">
            <label>
              <span>外部系统名称</span>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="例如：ERP 采购系统 / CRM 合同系统"
                required
              />
            </label>
            <label>
              <span>系统英文标识（选填，唯一键）</span>
              <input
                value={newClientKey}
                onChange={(e) => setNewClientKey(e.target.value)}
                placeholder="例如：erp_purchase（留空自动生成）"
              />
            </label>
            <label className="composer-field-full">
              <span>默认终审回调 Webhook 地址（选填，支持 http/https）</span>
              <input
                value={newWebhookUrl}
                onChange={(e) => setNewWebhookUrl(e.target.value)}
                placeholder="例如：https://erp.company.com/api/oa-webhook"
              />
            </label>
          </div>

          {templates.length > 0 ? (
            <div className="cc-org-groups">
              <span className="cc-org-group-label">
                授权可发起的流程模板（不勾选则允许调用全部已启用模板）
              </span>
              <div className="checkbox-group">
                {templates.map((tpl) => (
                  <label key={tpl.key}>
                    <input
                      type="checkbox"
                      checked={newAllowedTemplates.includes(tpl.key)}
                      onChange={() => toggleNewTemplate(tpl.key)}
                    />
                    <span>
                      {tpl.name}（{tpl.key}）
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <div className="form-actions">
            <button type="submit" disabled={isPending}>
              {isPending ? "正在创建…" : "生成 API Key 并创建应用"}
            </button>
          </div>
        </form>
      </section>

      {/* 2. 已接入外部应用列表 */}
      <section className="list-panel" aria-labelledby="ext-clients-list-title">
        <h2 id="ext-clients-list-title">已接入外部系统（{clients.length}）</h2>
        {clients.length === 0 ? (
          <p className="empty-state">尚未配置任何外部系统接入凭证，请在上方创建首个应用。</p>
        ) : (
          <div className="integration-client-list">
            {clients.map((client) => (
              <article key={client.id} className="integration-client-card">
                <div className="workflow-list-row">
                  <div className="workflow-list-info">
                    <strong>{client.name}</strong>
                    <div className="item-meta-row">
                      <span className={client.isActive ? "badge badge-success" : "badge badge-neutral"}>
                        {client.isActive ? "已启用" : "已停用"}
                      </span>
                      <span className="badge badge-neutral">标识：{client.clientKey}</span>
                      <span className="badge badge-accent">
                        Key 前缀：{client.apiKeyPrefix}…
                      </span>
                      <span className="badge badge-neutral">
                        模板权限：
                        {client.allowedTemplates.length === 0
                          ? "全部已启用模板"
                          : client.allowedTemplates.join("、")}
                      </span>
                    </div>
                    <small>
                      回调地址：{client.webhookUrl || "未配置（可在单据发起时动态传入 callbackUrl）"}
                      {" · "}最近调用：{client.lastUsedAt || "从未调用"}
                    </small>
                  </div>

                  <div className="workflow-list-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={isPending || !client.webhookUrl}
                      onClick={() => handleTestWebhook(client)}
                    >
                      测试回调
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={isPending}
                      onClick={() => handleRotate(client, false)}
                    >
                      轮换 Key
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={isPending}
                      onClick={() => handleToggleActive(client)}
                    >
                      {client.isActive ? "停用" : "启用"}
                    </button>
                    <button
                      type="button"
                      className="attachment-delete-btn"
                      disabled={isPending}
                      onClick={() => handleDelete(client)}
                    >
                      删除
                    </button>
                  </div>
                </div>

                <details className="integration-edit-details">
                  <summary>编辑回调地址、模板白名单与签名密钥</summary>
                  <form
                    className="document-form bpm-inline-form"
                    onSubmit={(e) => handleSaveClient(e, client.id)}
                  >
                    <input type="hidden" name="isActive" value={client.isActive ? "true" : "false"} />
                    <div className="composer-field-grid">
                      <label>
                        <span>外部系统名称</span>
                        <input name="name" defaultValue={client.name} required />
                      </label>
                      <label>
                        <span>默认 Webhook 回调地址</span>
                        <input
                          name="webhookUrl"
                          defaultValue={client.webhookUrl}
                          placeholder="https://example.com/oa-webhook"
                        />
                      </label>
                    </div>
                    <div className="integration-secret-inline">
                      <span>当前 Webhook 签名密钥：</span>
                      <code>{client.webhookSecret}</code>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => copyText(`sec_${client.id}`, client.webhookSecret)}
                      >
                        {copiedField === `sec_${client.id}` ? "已复制" : "复制"}
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={isPending}
                        onClick={() => handleRotate(client, true)}
                      >
                        同时轮换 Key 与签名密钥
                      </button>
                    </div>
                    <div className="cc-org-groups">
                      <span className="cc-org-group-label">
                        模板白名单（全不选则允许全部模板）
                      </span>
                      <div className="checkbox-group">
                        {templates.map((tpl) => (
                          <label key={tpl.key}>
                            <input
                              type="checkbox"
                              name="allowedTemplates"
                              value={tpl.key}
                              defaultChecked={client.allowedTemplates.includes(tpl.key)}
                            />
                            <span>
                              {tpl.name}（{tpl.key}）
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="form-actions">
                      <button type="submit" disabled={isPending}>
                        保存配置
                      </button>
                    </div>
                  </form>
                </details>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 3. Webhook 终审回调投递日志 */}
      <section className="list-panel" aria-labelledby="webhook-logs-title">
        <h2 id="webhook-logs-title">终审 Webhook 回调投递日志（最近 {deliveries.length} 条）</h2>
        {deliveries.length === 0 ? (
          <p className="empty-state">暂无 Webhook 投递记录。外部发起的公文走完终审或点击「测试回调」后将在此记录。</p>
        ) : (
          <div className="integration-table-wrap">
            <table className="integration-table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>外部系统 / 事件</th>
                  <th>关联公文 / 外部单号</th>
                  <th>目标地址与结果</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="tabular-cell">{d.createdAt}</td>
                    <td>
                      <strong>{d.clientName}</strong>
                      <div>
                        <span className="badge badge-neutral">
                          {webhookEventLabels[d.eventType] ?? d.eventType}
                        </span>
                      </div>
                    </td>
                    <td>
                      {d.documentId ? (
                        <Link className="item-title-link" href={`/documents/${d.documentId}`}>
                          {d.documentTitle || d.documentId}
                        </Link>
                      ) : (
                        <span>系统测试回调</span>
                      )}
                      {d.externalBizId ? (
                        <div className="muted-sub">外部单号：{d.externalBizId}</div>
                      ) : null}
                    </td>
                    <td>
                      <div className="item-meta-row">
                        <span
                          className={
                            d.status === "success"
                              ? "badge badge-success"
                              : d.status === "failed"
                                ? "badge badge-danger"
                                : "badge badge-warning"
                          }
                        >
                          {webhookDeliveryStatusLabels[d.status]}
                        </span>
                        {d.responseStatus !== null ? (
                          <span className="badge badge-neutral">HTTP {d.responseStatus}</span>
                        ) : null}
                        {d.durationMs !== null ? (
                          <span className="badge badge-neutral">{d.durationMs} ms</span>
                        ) : null}
                        <span className="badge badge-neutral">尝试 {d.attemptCount} 次</span>
                      </div>
                      <div className="muted-sub">{d.targetUrl}</div>
                      {d.errorMessage ? (
                        <div className="integration-err-note">{d.errorMessage}</div>
                      ) : null}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={isPending}
                        onClick={() => handleRetryDelivery(d.id)}
                      >
                        重推
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. 开放接口接入说明 */}
      <section className="list-panel" aria-labelledby="openapi-guide-title">
        <h2 id="openapi-guide-title">开放接口快速对接说明</h2>
        <div className="integration-doc-grid">
          <div className="integration-doc-block">
            <h3>1. 外部系统发起流程并自动启动</h3>
            <p className="free-flow-hint">
              接口：<code>POST /api/v1/workflows</code>（支持 <code>application/json</code> 含 Base64 附件或 <code>multipart/form-data</code> 传二进制文件）
            </p>
            <pre className="integration-code-box">{`POST /api/v1/workflows
Authorization: Bearer oa_live_你的API_Key
Idempotency-Key: erp-po-2026-0088
Content-Type: application/json

{
  "externalBizId": "PO-2026-0088",
  "templateKey": "purchase_request",
  "creatorEmail": "employee@example.com",
  "title": "关于 ERP 采购单 PO-2026-0088 的审批申请",
  "body": "<p>采购 5 台研发工作站，详见附件清单。</p>",
  "urgency": "urgent",
  "formData": { "amount": 65000 },
  "approvalSteps": [
    { "name": "部门主管审核", "approvalMode": "serial", "assigneeEmails": ["manager@example.com"] },
    { "name": "财务终审", "approvalMode": "countersign", "assigneeEmails": ["admin@example.com"] }
  ],
  "callbackUrl": "https://erp.company.com/api/oa-webhook",
  "attachments": [
    { "fileName": "采购清单.txt", "contentType": "text/plain", "contentBase64": "5LiA5Lu95rWL6K+V" }
  ]
}`}</pre>
          </div>

          <div className="integration-doc-block">
            <h3>2. 查询流程实时状态 &amp; Webhook 验签</h3>
            <p className="free-flow-hint">
              主动拉取：<code>GET /api/v1/workflows/:documentId</code>（携带相同 Bearer API Key）；终审完成后 OA 主动向回调地址发送签名 POST 请求。
            </p>
            <pre className="integration-code-box">{`// 终审回调请求头
X-OA-Event: workflow.approved | workflow.rejected
X-OA-Delivery-Id: <投递UUID>
X-OA-Timestamp: <Unix秒级时间戳>
X-OA-Signature: sha256=<HMAC-SHA256(webhookSecret, timestamp + "." + rawBody)>

// Node.js 验签示例
const expected = "sha256=" + crypto
  .createHmac("sha256", webhookSecret)
  .update(timestamp + "." + rawBody)
  .digest("hex");`}</pre>
          </div>
        </div>
      </section>
    </div>
  );
}
